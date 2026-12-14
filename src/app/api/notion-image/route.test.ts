import { APIErrorCode, APIResponseError } from '@notionhq/client';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

// Notion 과 이미지 원본(S3)은 호출하지 않는다.
const { retrieve, blockRetrieve } = vi.hoisted(() => ({
  retrieve: vi.fn(),
  blockRetrieve: vi.fn(),
}));
vi.mock('@/services/notion.client', () => ({
  notion: {
    pages: { retrieve },
    blocks: { retrieve: blockRetrieve, children: { list: vi.fn() } },
    dataSources: { query: vi.fn() },
  },
}));

const ID = '00000000-0000-4000-8000-000000000001';
const BLOCK_ID = '00000000-0000-4000-8000-000000000002';
const OTHER_ID = '00000000-0000-4000-8000-0000000000ff';
const COVER_URL =
  'https://prod-files-secure.s3.us-west-2.amazonaws.com/cover.png';
const BLOCK_URL =
  'https://prod-files-secure.s3.us-west-2.amazonaws.com/block.png';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const page = (published: boolean) => ({
  object: 'page',
  id: ID,
  archived: false,
  in_trash: false,
  cover: { type: 'file', file: { url: COVER_URL } },
  properties: { 발행: { type: 'checkbox', checkbox: published } },
});

const imageBlock = (overrides: Record<string, unknown> = {}) => ({
  object: 'block',
  id: BLOCK_ID,
  type: 'image',
  archived: false,
  in_trash: false,
  parent: { type: 'page_id', page_id: ID },
  image: { type: 'file', file: { url: BLOCK_URL } },
  ...overrides,
});

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/notion-image?${query}`));

const getCover = () => get(`type=cover&pageId=${ID}`);
const getBlockImage = () => get(`type=block&pageId=${ID}&blockId=${BLOCK_ID}`);

const notionNotFound = () =>
  new APIResponseError({
    code: APIErrorCode.ObjectNotFound,
    status: 404,
    message: 'not found',
    headers: new Headers(),
    rawBodyText: '{}',
    additional_data: undefined,
    request_id: undefined,
  });

const imageFetch = vi.fn();

/**
 * 업스트림 응답 대역. `content-length` 를 직접 지정해야 하는 경우가 있어
 * Response 생성자가 붙이는 헤더에 기대지 않고 필요한 부분만 흉내 낸다.
 */
const upstream = (init: {
  contentType?: string;
  contentLength?: string;
  byteLength?: number;
}) => {
  const headers = new Headers();
  if (init.contentType) headers.set('content-type', init.contentType);
  if (init.contentLength) headers.set('content-length', init.contentLength);
  const body = new Uint8Array(init.byteLength ?? 3);
  return {
    ok: true,
    status: 200,
    headers,
    arrayBuffer: async () => body.buffer,
  };
};

beforeEach(() => {
  retrieve.mockReset();
  blockRetrieve.mockReset();
  imageFetch.mockReset();
  imageFetch.mockResolvedValue(
    new Response(new Uint8Array([1, 2, 3]), {
      headers: { 'content-type': 'image/png' },
    }),
  );
  vi.stubGlobal('fetch', imageFetch);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /api/notion-image?type=cover: 블로그 글 커버 프록시', () => {
  it('발행된 글의 커버를 내려준다', async () => {
    retrieve.mockResolvedValue(page(true));
    const res = await getCover();
    expect(res.status).toBe(200);
    expect(imageFetch).toHaveBeenCalledWith(COVER_URL, expect.anything());
  });

  it('발행 체크가 꺼진 글의 커버는 404 이고 원본을 가져오지 않는다', async () => {
    retrieve.mockResolvedValue(page(false));
    const res = await getCover();
    expect(res.status).toBe(404);
    expect(imageFetch).not.toHaveBeenCalled();
  });

  it('없는 페이지 ID 는 404 다', async () => {
    retrieve.mockRejectedValue(notionNotFound());
    const res = await getCover();
    expect(res.status).toBe(404);
  });
});

describe('GET /api/notion-image: ID 형식 사전 검증', () => {
  it.each([
    ['빈 값', ''],
    ['UUID 가 아닌 문자열', 'not-a-uuid'],
    ['hex 가 아닌 32자', 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz'],
    ['경로 탈출 시도', '../../etc/passwd'],
  ])('커버의 pageId 가 %s 이면 Notion 을 부르지 않고 404', async (_, value) => {
    const res = await get(`type=cover&pageId=${encodeURIComponent(value)}`);
    expect(res.status).toBe(404);
    expect(retrieve).not.toHaveBeenCalled();
    expect(imageFetch).not.toHaveBeenCalled();
  });

  it('하이픈 없는 32자 hex 는 유효한 ID 로 받는다', async () => {
    retrieve.mockResolvedValue(page(true));
    const res = await get(`type=cover&pageId=${ID.replace(/-/g, '')}`);
    expect(res.status).toBe(200);
  });

  it('블록의 blockId 형식이 틀리면 Notion 을 부르지 않고 404', async () => {
    const res = await get(`type=block&pageId=${ID}&blockId=xyz`);
    expect(res.status).toBe(404);
    expect(retrieve).not.toHaveBeenCalled();
    expect(blockRetrieve).not.toHaveBeenCalled();
  });
});

describe('GET /api/notion-image?type=block: 본문 이미지 프록시', () => {
  it('발행된 글의 이미지 블록을 내려준다', async () => {
    retrieve.mockResolvedValue(page(true));
    blockRetrieve.mockResolvedValue(imageBlock());

    const res = await getBlockImage();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(imageFetch).toHaveBeenCalledWith(BLOCK_URL, expect.anything());
  });

  it('중첩 블록(부모가 block_id)도 그대로 내려준다', async () => {
    retrieve.mockResolvedValue(page(true));
    blockRetrieve.mockResolvedValue(
      imageBlock({ parent: { type: 'block_id', block_id: OTHER_ID } }),
    );

    const res = await getBlockImage();
    expect(res.status).toBe(200);
  });

  it('pageId 가 없으면 404 이고 블록을 조회하지 않는다', async () => {
    const res = await get(`type=block&blockId=${BLOCK_ID}`);
    expect(res.status).toBe(404);
    expect(blockRetrieve).not.toHaveBeenCalled();
    expect(imageFetch).not.toHaveBeenCalled();
  });

  it('미발행 글의 블록은 404 이고 블록을 조회하지 않는다', async () => {
    retrieve.mockResolvedValue(page(false));
    const res = await getBlockImage();
    expect(res.status).toBe(404);
    expect(blockRetrieve).not.toHaveBeenCalled();
    expect(imageFetch).not.toHaveBeenCalled();
  });

  it('블록의 부모가 요청한 글이 아니면 404 다', async () => {
    retrieve.mockResolvedValue(page(true));
    blockRetrieve.mockResolvedValue(
      imageBlock({ parent: { type: 'page_id', page_id: OTHER_ID } }),
    );

    const res = await getBlockImage();
    expect(res.status).toBe(404);
    expect(imageFetch).not.toHaveBeenCalled();
  });

  it('부모 page_id 는 하이픈·대소문자가 달라도 같은 글로 본다', async () => {
    const bare = ID.replace(/-/g, '').toUpperCase();
    retrieve.mockResolvedValue(page(true));
    blockRetrieve.mockResolvedValue(
      imageBlock({ parent: { type: 'page_id', page_id: bare } }),
    );

    const res = await getBlockImage();
    expect(res.status).toBe(200);
  });

  it('없는 블록 ID 는 500 이 아니라 404 다', async () => {
    retrieve.mockResolvedValue(page(true));
    blockRetrieve.mockRejectedValue(notionNotFound());

    const res = await getBlockImage();
    expect(res.status).toBe(404);
    expect(imageFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['보관된', { archived: true }],
    ['휴지통에 든', { in_trash: true }],
  ])('%s 블록은 404 다', async (_, overrides) => {
    retrieve.mockResolvedValue(page(true));
    blockRetrieve.mockResolvedValue(imageBlock(overrides));

    const res = await getBlockImage();
    expect(res.status).toBe(404);
    expect(imageFetch).not.toHaveBeenCalled();
  });

  it('이미지가 아닌 블록은 404 다', async () => {
    retrieve.mockResolvedValue(page(true));
    blockRetrieve.mockResolvedValue(
      imageBlock({ type: 'paragraph', image: undefined }),
    );

    const res = await getBlockImage();
    expect(res.status).toBe(404);
  });
});

describe('GET /api/notion-image: 업스트림 응답 제한', () => {
  beforeEach(() => {
    retrieve.mockResolvedValue(page(true));
  });

  it.each(['image/svg+xml', 'text/html', 'application/json', ''])(
    '허용 목록 밖의 Content-Type(%s)은 415 로 거절한다',
    async (contentType) => {
      imageFetch.mockResolvedValue(upstream({ contentType }));
      const res = await getCover();
      expect(res.status).toBe(415);
    },
  );

  it.each(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])(
    '허용 목록의 Content-Type(%s)은 그대로 내려준다',
    async (contentType) => {
      imageFetch.mockResolvedValue(upstream({ contentType }));
      const res = await getCover();
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe(contentType);
    },
  );

  it('Content-Type 의 파라미터는 떼고 비교한다', async () => {
    imageFetch.mockResolvedValue(
      upstream({ contentType: 'IMAGE/PNG; charset=binary' }),
    );
    const res = await getCover();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
  });

  it('content-length 가 10MB 를 넘으면 413 으로 거절한다', async () => {
    imageFetch.mockResolvedValue(
      upstream({
        contentType: 'image/png',
        contentLength: String(MAX_IMAGE_BYTES + 1),
      }),
    );
    const res = await getCover();
    expect(res.status).toBe(413);
  });

  it('content-length 가 없어도 실제 본문이 10MB 를 넘으면 413 이다', async () => {
    imageFetch.mockResolvedValue(
      upstream({ contentType: 'image/png', byteLength: MAX_IMAGE_BYTES + 1 }),
    );
    const res = await getCover();
    expect(res.status).toBe(413);
  });

  it('업스트림 호출에 타임아웃 시그널을 붙인다', async () => {
    await getCover();
    const [, options] = imageFetch.mock.calls[0];
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('https 가 아닌 커버 주소는 400 으로 거절한다', async () => {
    retrieve.mockResolvedValue({
      ...page(true),
      cover: {
        type: 'external',
        external: { url: 'http://evil.example/a.png' },
      },
    });

    const res = await getCover();
    expect(res.status).toBe(400);
    expect(imageFetch).not.toHaveBeenCalled();
  });
});
