import { siteConfig } from '@/lib/seo';
import { describe, expect, it, vi } from 'vitest';
import { metadata } from './page';

// 메타데이터만 본다. 3D 장면을 그리는 컴포넌트는 빈 껍데기로 바꾼다.
vi.mock('@/components/planet/PlanetExperience', () => ({
  default: () => null,
}));

describe('홈: openGraph', () => {
  it('루트 layout 의 값을 덮어써도 url·siteName·locale 이 남는다', () => {
    expect(metadata.openGraph).toMatchObject({
      url: siteConfig.url,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
    });
  });
});
