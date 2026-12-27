import PlanetExperience, {
  type ProjectBrief,
} from '@/components/planet/PlanetExperience';
import { portfolioItems } from '@/content/portfolio';
import { siteConfig } from '@/lib/seo';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    absolute: `${siteConfig.name} - 프론트엔드 개발자 포트폴리오 & 기술 블로그`,
  },
  description:
    '프론트엔드 개발자 김준희의 개인 사이트 코다로프트(Codaloft)입니다. React, Next.js, TypeScript를 활용한 웹 개발 프로젝트와 기술 블로그를 확인하세요.',
  keywords: [
    '프론트엔드 개발자',
    '포트폴리오',
    '기술 블로그',
    'React',
    'Next.js',
    'TypeScript',
    '웹 개발',
  ],
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: `${siteConfig.name} - 프론트엔드 개발자 포트폴리오 & 기술 블로그`,
    description:
      '프론트엔드 개발자 김준희의 개인 사이트 코다로프트(Codaloft)입니다. React, Next.js, TypeScript를 활용한 웹 개발 프로젝트와 기술 블로그를 확인하세요.',
    type: 'website',
    // Next.js 는 openGraph 를 병합하지 않고 통째로 바꾸므로 layout 의 값을 다시 적는다.
    url: siteConfig.url,
    siteName: siteConfig.name,
    locale: siteConfig.locale,
  },
};

/**
 * 홈. 3D로 그린 작은 행성 하나가 사이트의 입구입니다.
 * 프로필, 포트폴리오, 블로그는 여기에 그리지 않고 각 페이지로 가는 링크만 둡니다.
 */
export default function MainPage() {
  // 대표 프로젝트와 올릴 건물은 포트폴리오 파일의 planet 값이 정합니다.
  const projects: Record<string, ProjectBrief> = {};
  for (const item of portfolioItems) {
    if (!item.planet || projects[item.planet]) continue;
    projects[item.planet] = {
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      skills: item.skills.slice(0, 5),
      metrics: item.metrics.slice(0, 3),
    };
  }
  return <PlanetExperience projects={projects} />;
}
