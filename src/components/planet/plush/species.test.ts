import { describe, expect, it } from 'vitest';
import { DEFAULT_SPECIES, isSpecies, PLUSH_CAST, speciesName } from './species';

describe('고를 수 있는 캐릭터 목록', () => {
  it('여덟 가지이고 겹치는 종이 없습니다', () => {
    const species = PLUSH_CAST.map((c) => c.species);
    expect(species).toHaveLength(8);
    expect(new Set(species).size).toBe(8);
  });

  it('고르지 않은 방문자에게는 고양이가 보이고, 선택 화면에서도 맨 앞에 놓입니다', () => {
    expect(DEFAULT_SPECIES).toBe('cat');
    expect(PLUSH_CAST[0].species).toBe(DEFAULT_SPECIES);
  });

  it('모든 종에 화면에 적을 이름이 있습니다', () => {
    for (const { species, name } of PLUSH_CAST) {
      expect(name.length).toBeGreaterThan(0);
      expect(speciesName(species)).toBe(name);
    }
  });
});

describe('저장된 캐릭터 값 확인', () => {
  it('목록에 있는 종만 받아들입니다', () => {
    expect(isSpecies('fox')).toBe(true);
    expect(isSpecies('turtle')).toBe(false);
    expect(isSpecies('')).toBe(false);
    expect(isSpecies(null)).toBe(false);
    expect(isSpecies(undefined)).toBe(false);
  });
});
