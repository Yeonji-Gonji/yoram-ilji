import type { Metadata } from 'next';
import CharacterCandidates from '@/components/planet/CharacterCandidates';

/**
 * 리뉴얼 캐릭터의 생김새 후보를 나란히 보는 시안 페이지입니다.
 * 방향을 고르려고 만든 실험이라 검색에 노출하지 않고, 캐릭터를 정하면 지웁니다.
 */
export const metadata: Metadata = {
  title: '캐릭터 후보 시안',
  robots: { index: false, follow: false },
  alternates: { canonical: '/lab/characters' },
};

export default function CharacterLabPage() {
  return <CharacterCandidates />;
}
