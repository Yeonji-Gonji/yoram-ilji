import PortfolioListClient from '@/components/portfolio/PortfolioListClient';
import { getPortfolioCards } from '@/services/portfolio.api';
import { getPageViewsMap } from '@/lib/analytics';
import { siteConfig } from '@/lib/seo';
import { Metadata } from 'next';
import { Suspense } from 'react';

// 본문은 Git 정본이라 재생성이 필요 없고, 이 주기는 GA4 조회수를 다시 읽기 위한 것입니다.
export const revalidate = 60;

export const metadata: Metadata = {
  title: '포트폴리오',
  description:
    '프론트엔드 개발 및 UI/UX 디자인 프로젝트 경험과 작업물을 확인하세요. React, Next.js, TypeScript를 활용한 웹 개발 프로젝트를 소개합니다.',
  keywords: [
    '포트폴리오',
    '프론트엔드 개발',
    'UI/UX 디자인',
    'React',
    'Next.js',
    '웹 개발 프로젝트',
  ],
  alternates: {
    canonical: '/portfolio',
  },
  openGraph: {
    title: '포트폴리오 | ' + siteConfig.name,
    description:
      '프론트엔드 개발 및 UI/UX 디자인 프로젝트 경험과 작업물을 확인하세요.',
    type: 'website',
    url: `${siteConfig.url}/portfolio`,
    siteName: siteConfig.name,
    locale: siteConfig.locale,
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: '포트폴리오 | ' + siteConfig.name,
      },
    ],
  },
};

// searchParams 를 받으면 이 경로가 요청마다 동적으로 바뀌어 위 revalidate 가 CDN 캐시로 서지 않습니다.
// 그래서 `?category=` 는 서버가 읽지 않고 PortfolioListClient 안에서 읽습니다.
export default async function PortfolioPage() {
  const [cards, viewsMap] = await Promise.all([
    getPortfolioCards(),
    getPageViewsMap(),
  ]);

  return (
    <div className="max-w-7xl mx-auto px-5 lg:px-8">
      <h1 className="text-4xl font-medium mb-8">포트폴리오</h1>
      <Suspense fallback={null}>
        <PortfolioListClient cards={cards} viewsMap={viewsMap} />
      </Suspense>
    </div>
  );
}
