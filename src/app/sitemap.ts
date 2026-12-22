import { isBuildPhase } from '@/lib/build-phase';
import { siteConfig } from '@/lib/seo';
import { getBlogPosts } from '@/services/notion.api';
import { getPortfolioSlugs } from '@/services/portfolio.api';
import { NotionPage } from '@/types/notion.type';
import { MetadataRoute } from 'next';

/**
 * 1시간마다 다시 만든다. Notion 에 글을 올린 뒤 재배포하지 않아도
 * sitemap.xml 에 실리게 하려는 값이다.
 */
export const revalidate = 3600;

/**
 * 글의 최종 수정 시각. 수정일(last_edited_time) > 발행일(날짜) > 생성일 순으로 고른다.
 * 셋 다 없거나 날짜로 읽히지 않으면 undefined 를 돌려줘 lastModified 를 생략한다.
 */
function getPostLastModified(post: NotionPage): Date | undefined {
  const source =
    post.last_edited_time ||
    post.properties?.날짜?.date?.start ||
    post.created_time;
  if (!source) return undefined;

  const date = new Date(source);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = siteConfig.url;

  // 블로그 글. 운영 중에는 실패해도 나머지 페이지는 그대로 싣고, 빌드에서는 실패로 끝낸다.
  let posts: NotionPage[] = [];
  try {
    posts = await getBlogPosts();
  } catch (error) {
    if (isBuildPhase()) throw error;
    posts = [];
  }

  const blogPages: MetadataRoute.Sitemap = posts.map((post) => {
    const lastModified = getPostLastModified(post);
    return {
      url: `${baseUrl}/blog/${post.id}`,
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    };
  });

  // 목록 페이지의 수정 시각은 가장 최근에 손본 글을 따른다.
  const blogListLastModified = blogPages.reduce<Date | undefined>(
    (latest, page) => {
      const current = page.lastModified;
      if (!(current instanceof Date)) return latest;
      return !latest || current > latest ? current : latest;
    },
    undefined,
  );

  // 정적 페이지들. 내용이 바뀌지 않았는데 매 재검증마다 현재 시각을 찍지 않도록
  // lastModified 를 넣지 않는다(크롤러에 거짓 갱신 신호를 주지 않기 위함).
  const staticPages: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${baseUrl}/blog`,
      ...(blogListLastModified ? { lastModified: blogListLastModified } : {}),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/portfolio`,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/profile`,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
  ];

  // 포트폴리오 상세 페이지들
  const portfolioSlugs = await getPortfolioSlugs();
  const portfolioPages: MetadataRoute.Sitemap = portfolioSlugs.map((slug) => ({
    url: `${baseUrl}/portfolio/${slug}`,
    changeFrequency: 'monthly' as const,
    priority: 0.6,
  }));

  return [...staticPages, ...portfolioPages, ...blogPages];
}
