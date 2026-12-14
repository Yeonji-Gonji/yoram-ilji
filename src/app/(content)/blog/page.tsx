import BlogListClient from '@/components/blog/BlogListClient';
import type { BlogCardItem } from '@/components/common/BlogCard';
import { getPageViewsMap } from '@/lib/analytics';
import { siteConfig } from '@/lib/seo';
import { getBlogPosts } from '@/services/notion.api';
import { getNotionBlogImageUrl, getNotionBlogTitle } from '@/utils/getResource';
import { getProxiedCoverUrl } from '@/utils/notion-image-url';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: '블로그',
  description:
    '프론트엔드 개발, React, Next.js, TypeScript 등 웹 개발을 공부하며 정리한 기술 글을 기록합니다.',
  keywords: [
    '기술 블로그',
    '프론트엔드',
    'React',
    'Next.js',
    'TypeScript',
    'JavaScript',
    '웹 개발',
    '개발 블로그',
  ],
  alternates: {
    canonical: '/blog',
  },
  openGraph: {
    title: '블로그 | ' + siteConfig.name,
    description:
      '프론트엔드 개발, React, Next.js, TypeScript 등 웹 개발 관련 기술 글을 공유합니다.',
    type: 'website',
    url: `${siteConfig.url}/blog`,
    siteName: siteConfig.name,
    locale: siteConfig.locale,
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: '블로그 | ' + siteConfig.name,
      },
    ],
  },
};

export const revalidate = 60;

export default async function BlogPage() {
  const [posts, viewsMap] = await Promise.all([
    getBlogPosts(),
    getPageViewsMap(),
  ]);

  // 카드에 쓰는 값만 남겨 넘깁니다. raw NotionPage 를 그대로 넘기면 RSC 페이로드가 글 수만큼 불어납니다.
  const items: BlogCardItem[] = posts.map((post) => ({
    id: post.id,
    title: getNotionBlogTitle(post),
    category: post.properties.카테고리.select?.name ?? null,
    date:
      post.properties.날짜?.date?.start ?? post.properties.생성일.created_time,
    coverImageUrl: getProxiedCoverUrl(getNotionBlogImageUrl(post), post.id),
  }));

  return (
    <div className="max-w-7xl mx-auto px-5 lg:px-8">
      <h1 className="text-4xl font-medium mb-8">블로그</h1>
      <BlogListClient posts={items} viewsMap={viewsMap} />
    </div>
  );
}
