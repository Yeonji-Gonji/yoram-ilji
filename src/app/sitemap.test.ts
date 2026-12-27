import { siteConfig } from '@/lib/seo';
import type { NotionPage } from '@/types/notion.type';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import sitemap, { revalidate } from './sitemap';

const { getBlogPosts, getPortfolioSlugs } = vi.hoisted(() => ({
  getBlogPosts: vi.fn(),
  getPortfolioSlugs: vi.fn(),
}));
vi.mock('@/services/notion.api', () => ({ getBlogPosts }));
vi.mock('@/services/portfolio.api', () => ({ getPortfolioSlugs }));

const BASE = siteConfig.url;

type PostDates = {
  lastEdited?: string;
  date?: string | null;
  created?: string;
};

const post = (id: string, { lastEdited, date, created }: PostDates) =>
  ({
    object: 'page',
    id,
    created_time: created ?? '',
    last_edited_time: lastEdited ?? '',
    properties: {
      날짜: { type: 'date', date: date ? { start: date } : null },
    },
  }) as unknown as NotionPage;

const entry = (
  entries: Awaited<ReturnType<typeof sitemap>>,
  url: string,
) => entries.find((item) => item.url === url);

beforeEach(() => {
  getBlogPosts.mockReset();
  getPortfolioSlugs.mockReset();
  getBlogPosts.mockResolvedValue([]);
  getPortfolioSlugs.mockResolvedValue(['ai-agent-embed-sdk']);
});

describe('sitemap 재검증', () => {
  it('1시간마다 다시 만든다', () => {
    expect(revalidate).toBe(3600);
  });
});

describe('블로그 글의 lastModified', () => {
  it('수정일이 있으면 수정일을 쓴다', async () => {
    getBlogPosts.mockResolvedValue([
      post('p1', {
        lastEdited: '2026-11-20T00:00:00.000Z',
        date: '2026-11-17',
        created: '2026-11-01T00:00:00.000Z',
      }),
    ]);

    const blog = entry(await sitemap(), `${BASE}/blog/p1`);
    expect(blog?.lastModified).toEqual(new Date('2026-11-20T00:00:00.000Z'));
  });

  it('수정일이 없으면 날짜 속성을 쓴다', async () => {
    getBlogPosts.mockResolvedValue([
      post('p2', { date: '2026-11-17', created: '2026-11-01T00:00:00.000Z' }),
    ]);

    const blog = entry(await sitemap(), `${BASE}/blog/p2`);
    expect(blog?.lastModified).toEqual(new Date('2026-11-17'));
  });

  it('수정일과 날짜가 모두 없으면 생성일을 쓴다', async () => {
    getBlogPosts.mockResolvedValue([
      post('p3', { date: null, created: '2026-11-01T00:00:00.000Z' }),
    ]);

    const blog = entry(await sitemap(), `${BASE}/blog/p3`);
    expect(blog?.lastModified).toEqual(new Date('2026-11-01T00:00:00.000Z'));
  });

  it('쓸 수 있는 날짜가 없으면 lastModified 를 생략한다', async () => {
    getBlogPosts.mockResolvedValue([post('p4', { date: null })]);

    const blog = entry(await sitemap(), `${BASE}/blog/p4`);
    expect(blog).toBeDefined();
    expect(blog?.lastModified).toBeUndefined();
  });

  it('100건을 넘겨받은 글을 전부 싣는다', async () => {
    getBlogPosts.mockResolvedValue(
      Array.from({ length: 131 }, (_, index) =>
        post(`p${index}`, { lastEdited: '2026-11-20T00:00:00.000Z' }),
      ),
    );

    const entries = await sitemap();
    const blogPages = entries.filter((item) =>
      item.url.startsWith(`${BASE}/blog/`),
    );
    expect(blogPages).toHaveLength(131);
  });
});

describe('블로그 목록 페이지', () => {
  it('가장 최근 글의 수정 시각을 따른다', async () => {
    getBlogPosts.mockResolvedValue([
      post('p1', { lastEdited: '2026-11-20T00:00:00.000Z' }),
      post('p2', { lastEdited: '2026-12-01T00:00:00.000Z' }),
      post('p3', { lastEdited: '2026-10-05T00:00:00.000Z' }),
    ]);

    const list = entry(await sitemap(), `${BASE}/blog`);
    expect(list?.lastModified).toEqual(new Date('2026-12-01T00:00:00.000Z'));
  });

  it('글이 없으면 lastModified 를 생략한다', async () => {
    const list = entry(await sitemap(), `${BASE}/blog`);
    expect(list).toBeDefined();
    expect(list?.lastModified).toBeUndefined();
  });
});

describe('정적·포트폴리오 페이지', () => {
  it('매 재검증마다 찍히는 현재 시각을 넣지 않는다', async () => {
    getBlogPosts.mockResolvedValue([
      post('p1', { lastEdited: '2026-11-20T00:00:00.000Z' }),
    ]);

    const entries = await sitemap();
    const noDateUrls = [
      BASE,
      `${BASE}/portfolio`,
      `${BASE}/profile`,
      `${BASE}/portfolio/ai-agent-embed-sdk`,
    ];

    for (const url of noDateUrls) {
      const item = entry(entries, url);
      expect(item, url).toBeDefined();
      expect(item?.lastModified, url).toBeUndefined();
    }
  });
});

describe('Notion 조회 실패', () => {
  it('정적·포트폴리오 페이지는 그대로 싣는다', async () => {
    getBlogPosts.mockRejectedValue(new Error('rate_limited'));

    const entries = await sitemap();

    expect(entry(entries, BASE)).toBeDefined();
    expect(entry(entries, `${BASE}/portfolio/ai-agent-embed-sdk`)).toBeDefined();
    expect(entries.some((item) => item.url.startsWith(`${BASE}/blog/`))).toBe(
      false,
    );
  });
});
