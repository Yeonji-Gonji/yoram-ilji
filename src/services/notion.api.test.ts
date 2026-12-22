import {
  getBlogPosts,
  getPostsByCategory,
  getPublishedPosts,
} from '@/services/notion.api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Notion 은 호출하지 않는다. dataSources.query 만 바꿔 끼워 커서 순회를 재현한다.
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@/services/notion.client', () => ({
  notion: {
    pages: { retrieve: vi.fn() },
    blocks: { retrieve: vi.fn(), children: { list: vi.fn() } },
    dataSources: { query },
  },
}));

/** 글 1건 모양. 목록 조회는 id 만 보면 충분하다. */
const post = (id: string) => ({ object: 'page', id });

/** 커서 순회 한 페이지 분량의 응답. */
const page = (ids: string[], nextCursor: string | null) => ({
  object: 'list',
  type: 'page_or_data_source',
  page_or_data_source: {},
  results: ids.map(post),
  has_more: nextCursor !== null,
  next_cursor: nextCursor,
});

const ids = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}-${index + 1}`);

beforeEach(() => {
  query.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => vi.unstubAllEnvs());

describe('발행 글 목록 커서 순회', () => {
  it('100건 + 31건을 모두 합쳐 131건을 돌려준다', async () => {
    const first = ids('a', 100);
    const second = ids('b', 31);
    query
      .mockResolvedValueOnce(page(first, 'cursor-2'))
      .mockResolvedValueOnce(page(second, null));

    const posts = await getBlogPosts();

    expect(query).toHaveBeenCalledTimes(2);
    expect(posts).toHaveLength(131);
    expect(posts.map((item) => item.id)).toEqual([...first, ...second]);
  });

  it('한 번에 100건씩 요청하고 다음 요청에 직전 커서를 넘긴다', async () => {
    query
      .mockResolvedValueOnce(page(ids('a', 100), 'cursor-2'))
      .mockResolvedValueOnce(page(ids('b', 31), null));

    await getBlogPosts();

    expect(query.mock.calls[0][0]).toMatchObject({ page_size: 100 });
    expect(query.mock.calls[0][0].start_cursor).toBeUndefined();
    expect(query.mock.calls[1][0]).toMatchObject({
      page_size: 100,
      start_cursor: 'cursor-2',
    });
  });

  it('첫 응답의 has_more 가 false 면 한 번만 조회하고 멈춘다', async () => {
    query.mockResolvedValueOnce(page(ids('a', 12), null));

    const posts = await getBlogPosts();

    expect(query).toHaveBeenCalledTimes(1);
    expect(posts).toHaveLength(12);
  });

  it('has_more 가 true 여도 next_cursor 가 없으면 멈춘다', async () => {
    query.mockResolvedValueOnce({ ...page(ids('a', 5), null), has_more: true });

    const posts = await getBlogPosts();

    expect(query).toHaveBeenCalledTimes(1);
    expect(posts).toHaveLength(5);
  });

  it('커서가 끝나지 않아도 안전 상한 50페이지에서 멈춘다', async () => {
    query.mockImplementation(async () => page(ids('a', 100), 'cursor-next'));

    const posts = await getBlogPosts();

    expect(query).toHaveBeenCalledTimes(50);
    expect(posts).toHaveLength(5000);
  });

  it('조회가 실패하면 빈 배열을 돌려준다', async () => {
    query.mockRejectedValueOnce(new Error('rate_limited'));

    expect(await getBlogPosts()).toEqual([]);
  });

  it('빌드 중에는 조회 실패를 그대로 던진다', async () => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    query.mockRejectedValueOnce(new Error('rate_limited'));

    await expect(getBlogPosts()).rejects.toThrow('rate_limited');
  });

  it('두 번째 페이지에서 실패해도 빈 배열을 돌려준다', async () => {
    query
      .mockResolvedValueOnce(page(ids('a', 100), 'cursor-2'))
      .mockRejectedValueOnce(new Error('rate_limited'));

    expect(await getBlogPosts()).toEqual([]);
  });
});

describe('getPublishedPosts', () => {
  it('모든 페이지를 합친 응답을 돌려주고 has_more 를 닫는다', async () => {
    query
      .mockResolvedValueOnce(page(ids('a', 100), 'cursor-2'))
      .mockResolvedValueOnce(page(ids('b', 31), null));

    const response = await getPublishedPosts();

    expect(query).toHaveBeenCalledTimes(2);
    expect(response.results).toHaveLength(131);
    expect(response.has_more).toBe(false);
    expect(response.next_cursor).toBeNull();
    expect(response.object).toBe('list');
  });

  it('발행 체크 글만 거르는 필터를 그대로 넘긴다', async () => {
    query.mockResolvedValueOnce(page(ids('a', 1), null));

    await getPublishedPosts();

    expect(query.mock.calls[0][0].filter).toEqual({
      property: '발행',
      checkbox: { equals: true },
    });
  });
});

describe('getPostsByCategory', () => {
  it('카테고리 조회도 모든 페이지를 합친다', async () => {
    query
      .mockResolvedValueOnce(page(ids('a', 100), 'cursor-2'))
      .mockResolvedValueOnce(page(ids('b', 7), null));

    const posts = await getPostsByCategory('프로젝트');

    expect(query).toHaveBeenCalledTimes(2);
    expect(posts).toHaveLength(107);
  });
});
