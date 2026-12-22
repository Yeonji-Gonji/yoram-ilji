import { siteConfig } from '@/lib/seo';
import { describe, expect, it, vi } from 'vitest';
import { metadata } from './page';

// 메타데이터만 본다. Notion 과 3D·섹션 컴포넌트는 빈 껍데기로 바꾼다.
vi.mock('@/services/notion.client', () => ({ notion: {} }));
vi.mock('@/components/home/BlogSection', () => ({ default: () => null }));
vi.mock('@/components/home/BubbleModelScene', () => ({ default: () => null }));
vi.mock('@/components/home/ContactSection', () => ({ default: () => null }));
vi.mock('@/components/home/DesignBannerSection', () => ({
  default: () => null,
}));
vi.mock('@/components/home/DevelopmentSection', () => ({
  default: () => null,
}));
vi.mock('@/components/home/HomeHeroSection', () => ({ default: () => null }));

describe('홈: openGraph', () => {
  it('루트 layout 의 값을 덮어써도 url·siteName·locale 이 남는다', () => {
    expect(metadata.openGraph).toMatchObject({
      url: siteConfig.url,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
    });
  });
});
