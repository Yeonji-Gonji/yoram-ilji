import type { Metadata } from 'next';
import PlanetExperience, { type ProjectBrief } from '@/components/planet/PlanetExperience';
import { portfolioItems } from '@/content/portfolio';

/**
 * 리뉴얼 그래픽 컨셉 "작은 행성"의 시안 페이지입니다.
 * 방향을 확인하려고 만든 실험이라 검색에 노출하지 않습니다.
 */
export const metadata: Metadata = {
  title: '작은 행성 시안',
  robots: { index: false, follow: false },
  alternates: { canonical: '/lab/planet' },
};

export default function PlanetLabPage() {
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
