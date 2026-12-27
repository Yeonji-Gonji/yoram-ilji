import { describe, expect, it } from 'vitest';
import { DEFAULT_SPECIES, isSpecies, PLUSH_CAST, plushCharacter } from './species';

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

  it('모든 캐릭터에 이름, 동물, 이름의 뜻이 있고 이름이 겹치지 않습니다', () => {
    for (const entry of PLUSH_CAST) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.animal.length).toBeGreaterThan(0);
      expect(entry.meaning.length).toBeGreaterThan(0);
      expect(plushCharacter(entry.species)).toBe(entry);
    }
    expect(new Set(PLUSH_CAST.map((c) => c.name)).size).toBe(8);
  });

  it('기본 캐릭터인 고양이의 이름은 사이트 이름에서 딴 코다입니다', () => {
    expect(plushCharacter(DEFAULT_SPECIES)).toMatchObject({ name: '코다', animal: '고양이' });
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
