import {
  generateArticleJsonLd,
  generatePersonJsonLd,
  generatePortfolioJsonLd,
  generateProfilePageJsonLd,
  safeJsonLd,
  siteConfig,
} from '@/lib/seo';
import { describe, expect, it } from 'vitest';

const article = (
  overrides: Partial<Parameters<typeof generateArticleJsonLd>[0]> = {},
) =>
  generateArticleJsonLd({
    title: '테스트 글',
    description: '요약',
    publishedTime: '2026-11-01',
    author: siteConfig.author.name,
    url: `${siteConfig.url}/blog/test`,
    ...overrides,
  });

const portfolio = (
  overrides: Partial<Parameters<typeof generatePortfolioJsonLd>[0]> = {},
) =>
  generatePortfolioJsonLd({
    title: 'AI 에이전트 SaaS 자사 웹서비스',
    description: '설명',
    url: `${siteConfig.url}/portfolio/ai-agent-saas-web`,
    ...overrides,
  });

describe('safeJsonLd', () => {
  it('본문의 </script> 가 스크립트를 끊지 못하게 < 를 피한다', () => {
    const json = safeJsonLd({ description: '</script><img onerror=1>' });
    expect(json).not.toContain('</script>');
    expect(json).not.toContain('<');
    expect(json).toContain('\\u003c/script>');
  });

  it('피한 문자열도 같은 값으로 다시 읽힌다', () => {
    const data = { description: '조건식 a < b 와 </script>' };
    expect(JSON.parse(safeJsonLd(data))).toEqual(data);
  });
});

describe('generateArticleJsonLd', () => {
  it('블로그 글 타입(BlogPosting)과 언어를 적는다', () => {
    const jsonLd = article();
    expect(jsonLd['@type']).toBe('BlogPosting');
    expect(jsonLd.inLanguage).toBe(siteConfig.language);
  });

  it('카테고리를 articleSection 으로 적고, 없으면 필드를 뺀다', () => {
    expect(article({ category: '개발' }).articleSection).toBe('개발');
    expect(article().articleSection).toBeUndefined();
  });

  it('발행사 로고로 favicon.ico 대신 /apple-icon 을 쓴다', () => {
    expect(article().publisher.logo.url).toBe(`${siteConfig.url}/apple-icon`);
  });

  it('작성자에 사람 페이지 주소를 붙인다', () => {
    expect(article().author).toEqual({
      '@type': 'Person',
      name: siteConfig.author.name,
      url: siteConfig.author.url,
    });
  });
});

describe('generatePortfolioJsonLd', () => {
  it('public 기준 상대 경로 썸네일을 절대 URL 로 바꾼다', () => {
    const jsonLd = portfolio({ image: '/portfolio/ai-agent-saas-web/cover.webp' });
    expect(jsonLd.image).toBe(
      `${siteConfig.url}/portfolio/ai-agent-saas-web/cover.webp`,
    );
  });

  it('이미 절대 URL 인 썸네일은 그대로 둔다', () => {
    const absolute = 'https://cdn.example.com/cover.webp';
    expect(portfolio({ image: absolute }).image).toBe(absolute);
  });

  it.each([
    ['2025.09 - 운영 중 (LIVE)', '2025-09'],
    ['2026 · 운영 중', '2026'],
    ['2020.12 - 2021.03', '2020-12'],
    ['2026.01 - 2026.07 (현장 운영 3일)', '2026-01'],
    ['2021', '2021'],
  ])('기간 "%s" 를 ISO 8601 "%s" 로 적는다', (period, expected) => {
    expect(portfolio({ dateCreated: period }).dateCreated).toBe(expected);
  });

  it('연도를 찾을 수 없으면 dateCreated 를 비운다', () => {
    expect(portfolio({ dateCreated: '운영 중' }).dateCreated).toBeUndefined();
    expect(portfolio().dateCreated).toBeUndefined();
  });
});

describe('generatePersonJsonLd', () => {
  it('같은 사람으로 묶이도록 본명과 다른 표기를 함께 적는다', () => {
    const jsonLd = generatePersonJsonLd();
    expect(jsonLd.name).toBe('김준희');
    expect(jsonLd.alternateName).toEqual(['MODAC', '준희', 'JUNHEI KIM']);
  });

  it('소속과 직함을 적는다', () => {
    const jsonLd = generatePersonJsonLd();
    expect(jsonLd.worksFor).toEqual({
      '@type': 'Organization',
      name: '주식회사 업폴 (Upfall)',
    });
    expect(jsonLd.jobTitle).toBe('프로덕트 엔지니어 · 프론트엔드 개발자');
  });

  it('아는 분야에 SEO·GEO 가 들어 있다', () => {
    expect(generatePersonJsonLd().knowsAbout).toEqual(
      expect.arrayContaining(['SEO', 'GEO', 'AI Agent SDK']),
    );
  });

  it('프로필 페이지의 mainEntity 도 같은 사람 값을 쓴다', () => {
    const person = generatePersonJsonLd();
    const profile = generateProfilePageJsonLd();
    expect(profile.mainEntity).toMatchObject({
      name: person.name,
      alternateName: person.alternateName,
      worksFor: person.worksFor,
      sameAs: person.sameAs,
    });
  });
});
