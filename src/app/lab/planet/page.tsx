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

/** 건물 자리와 그 자리에 올릴 프로젝트. 시안용으로 임시로 고른 네 건입니다. */
const FEATURED: Record<string, string> = {
  shop: 'voidx-payment',
  blocks: 'voidx-addon-sdk',
  dome: 'booth-3d-webapp',
  pool: 'oneul-swim',
};

export default function PlanetLabPage() {
  const projects: Record<string, ProjectBrief> = {};
  for (const [site, id] of Object.entries(FEATURED)) {
    const item = portfolioItems.find((p) => p.id === id);
    if (!item) continue;
    projects[site] = {
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      skills: item.skills.slice(0, 5),
      metrics: item.metrics.slice(0, 3),
    };
  }
  return <PlanetExperience projects={projects} />;
}
