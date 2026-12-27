import type { Metadata } from 'next';
import CharacterGallery from '@/components/planet/CharacterGallery';

/**
 * 리뉴얼 캐릭터 여덟 가지를 크게 돌려 보는 시안 페이지입니다.
 * 색과 비율을 다듬는 동안 확인하려고 둔 페이지라 검색에 노출하지 않고, 리뉴얼을 공개하기 전에 지웁니다.
 */
export const metadata: Metadata = {
  title: '캐릭터 시안',
  robots: { index: false, follow: false },
  alternates: { canonical: '/lab/characters' },
};

export default function CharacterLabPage() {
  return <CharacterGallery />;
}
