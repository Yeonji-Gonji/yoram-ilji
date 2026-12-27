import { portfolioItems } from '@/content/portfolio';
import { describe, expect, it } from 'vitest';

describe('리뉴얼 3D 홈의 대표 프로젝트', () => {
  const featured = portfolioItems.filter((item) => item.planet);

  it('건물 하나에 프로젝트 하나만 올린다', () => {
    const buildings = featured.map((item) => item.planet);
    expect(new Set(buildings).size).toBe(buildings.length);
  });

  it('대표 프로젝트는 4건 이하다', () => {
    expect(featured.length).toBeLessThanOrEqual(4);
  });

  it('미리 지어 둔 건물 종류만 고른다', () => {
    for (const item of featured) {
      expect(['shop', 'blocks', 'dome', 'pool']).toContain(item.planet);
    }
  });
});
