import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_HOSTS,
  buildPageViewsReportRequest,
  normalizePath,
} from './analytics';

describe('normalizePath', () => {
  it('끝 슬래시를 제거한다', () => {
    expect(normalizePath('/blog/')).toBe('/blog');
    expect(normalizePath('/portfolio/helfit/')).toBe('/portfolio/helfit');
  });

  it('슬래시가 여러 개 붙어도 모두 제거한다', () => {
    expect(normalizePath('/blog///')).toBe('/blog');
  });

  it('루트 경로는 그대로 둔다', () => {
    expect(normalizePath('/')).toBe('/');
  });

  it('끝 슬래시가 없으면 원본을 유지한다', () => {
    expect(normalizePath('/blog')).toBe('/blog');
  });

  it('정규화 후 같은 경로는 같은 키가 된다', () => {
    expect(normalizePath('/blog/')).toBe(normalizePath('/blog'));
  });
});

describe('buildPageViewsReportRequest', () => {
  const request = buildPageViewsReportRequest('544610937');

  it('속성 ID를 property 경로에 넣는다', () => {
    expect(request.property).toBe('properties/544610937');
  });

  it('운영 호스트만 집계하도록 hostName 필터를 건다', () => {
    const filter = request.dimensionFilter?.filter;
    expect(filter?.fieldName).toBe('hostName');
    expect(filter?.inListFilter?.values).toEqual([...PRODUCTION_HOSTS]);
  });

  it('localhost 는 집계 대상에 없다', () => {
    const values = request.dimensionFilter?.filter?.inListFilter?.values ?? [];
    expect(values).not.toContain('localhost');
  });

  it('현재 운영 도메인과 예전 도메인을 함께 집계한다', () => {
    const values = request.dimensionFilter?.filter?.inListFilter?.values ?? [];
    expect(values).toEqual(
      expect.arrayContaining([
        'codaloft.com',
        'www.codaloft.com',
        'yoramilji.kr',
      ]),
    );
  });

  it('경로별 페이지뷰 차원·지표를 요청한다', () => {
    expect(request.dimensions).toEqual([{ name: 'pagePath' }]);
    expect(request.metrics).toEqual([{ name: 'screenPageViews' }]);
  });
});
