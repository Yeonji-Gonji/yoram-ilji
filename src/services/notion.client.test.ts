import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PAGE_ID = '00000000-0000-4000-8000-000000000001';
const fetchMock = vi.fn();

const ok = () =>
  new Response(JSON.stringify({ object: 'page', id: PAGE_ID }), { status: 200 });
const rateLimited = (retryAfter: number) =>
  new Response(
    JSON.stringify({
      object: 'error',
      status: 429,
      code: 'rate_limited',
      message: 'slow down',
    }),
    { status: 429, headers: { 'retry-after': String(retryAfter) } },
  );

/** 스케줄러 상태가 모듈에 있으므로 테스트마다 새로 불러온다. */
const load = async (phase = '') => {
  vi.stubEnv('NEXT_PHASE', phase);
  vi.resetModules();
  return (await import('./notion.client')).notion;
};

const BUILD = 'phase-production-build';

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('notion 클라이언트', () => {
  it('429 를 받으면 retry-after 동안 다른 요청도 보내지 않고, 지나면 모두 끝낸다', async () => {
    const notion = await load(BUILD);
    fetchMock.mockImplementation(async () => ok());
    fetchMock.mockImplementationOnce(async () => rateLimited(30));

    const all = Promise.all(
      Array.from({ length: 5 }, () => notion.pages.retrieve({ page_id: PAGE_ID })),
    );
    await vi.advanceTimersByTimeAsync(29_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(await all).toHaveLength(5);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('빌드에서는 대기 합계가 60초를 넘어도 시간 초과 없이 이어 간다', async () => {
    const notion = await load(BUILD);
    fetchMock
      .mockImplementationOnce(async () => rateLimited(58))
      .mockImplementationOnce(async () => rateLimited(58))
      .mockImplementation(async () => ok());

    const request = notion.pages.retrieve({ page_id: PAGE_ID });
    await vi.advanceTimersByTimeAsync(120_000);
    await expect(request).resolves.toMatchObject({ id: PAGE_ID });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('운영 중에는 제한 시간 안에 못 끝낼 429 를 기다리지 않고 오류로 돌려준다', async () => {
    const notion = await load();
    fetchMock.mockImplementation(async () => rateLimited(65));

    const request = notion.pages.retrieve({ page_id: PAGE_ID });
    const rejected = expect(request).rejects.toMatchObject({
      code: 'rate_limited',
    });
    await vi.advanceTimersByTimeAsync(1_000);
    await rejected;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('시간 초과로 포기한 요청은 줄에 남아 있어도 나중에 보내지 않는다', async () => {
    const notion = await load();
    fetchMock.mockImplementation(async () => rateLimited(65));

    const first = notion.pages.retrieve({ page_id: PAGE_ID }).catch(() => 'failed');
    const second = notion.pages.retrieve({ page_id: PAGE_ID }).catch(() => 'failed');
    await vi.advanceTimersByTimeAsync(200_000);
    expect(await Promise.all([first, second])).toEqual(['failed', 'failed']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('응답 없는 시도는 취소하고 다시 시도한다', async () => {
    const notion = await load(BUILD);
    const controller = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValueOnce(controller.signal);
    fetchMock
      .mockImplementationOnce(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) => {
            init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      )
      .mockImplementation(async () => ok());

    const request = notion.pages.retrieve({ page_id: PAGE_ID });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(timeout).toHaveBeenCalledWith(20_000);
    controller.abort();
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(request).resolves.toMatchObject({ id: PAGE_ID });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
