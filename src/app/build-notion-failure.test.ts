import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as feed } from './feed.xml/route';
import { GET as llms } from './llms.txt/route';
import sitemap from './sitemap';

const { getBlogPosts } = vi.hoisted(() => ({ getBlogPosts: vi.fn() }));
vi.mock('@/services/notion.api', () => ({ getBlogPosts }));

const targets: [string, () => Promise<unknown>][] = [
  ['sitemap.xml', sitemap],
  ['feed.xml', feed],
  ['llms.txt', llms],
];

beforeEach(() => {
  getBlogPosts.mockRejectedValue(new Error('rate_limited'));
});
afterEach(() => vi.unstubAllEnvs());

describe('글 목록 조회 실패', () => {
  it.each(targets)('%s: 빌드 중에는 실패로 끝낸다', async (_name, run) => {
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    await expect(run()).rejects.toThrow('rate_limited');
  });

  it.each(targets)('%s: 운영 중에는 글 없이 응답한다', async (_name, run) => {
    await expect(run()).resolves.toBeDefined();
  });
});
