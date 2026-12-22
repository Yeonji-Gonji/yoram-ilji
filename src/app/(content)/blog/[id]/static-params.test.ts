import { describe, expect, it, vi } from 'vitest';
import { generateStaticParams } from './page';

const { getBlogPosts } = vi.hoisted(() => ({ getBlogPosts: vi.fn() }));
vi.mock('@/services/notion.api', () => ({ getBlogPosts }));
vi.mock('@/lib/analytics', () => ({ getViewsForPath: vi.fn() }));
vi.mock('@/components/common/NotionBlock', () => ({ default: () => null }));
vi.mock('@/components/common/ViewCount', () => ({ default: () => null }));
vi.mock('next/image', () => ({ default: () => null }));

const posts = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `post-${index + 1}` }));

describe('빌드에서 미리 만드는 글', () => {
  it('목록 앞쪽(최신) 30개만 만든다', async () => {
    getBlogPosts.mockResolvedValue(posts(131));
    expect(await generateStaticParams()).toEqual(posts(30));
  });

  it('30개보다 적으면 모두 만든다', async () => {
    getBlogPosts.mockResolvedValue(posts(5));
    expect(await generateStaticParams()).toEqual(posts(5));
  });
});
