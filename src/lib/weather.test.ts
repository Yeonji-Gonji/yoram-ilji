import {
  FALLBACK_WEATHER,
  fromWeatherCode,
  toWeather,
  weatherUrl,
  WEATHER_PLACE,
} from '@/lib/weather';
import { describe, expect, it } from 'vitest';

const response = (current: Record<string, unknown>) => ({ current });

describe('fromWeatherCode', () => {
  it('맑음과 구름을 가른다', () => {
    expect(fromWeatherCode(0).kind).toBe('clear');
    expect(fromWeatherCode(1).kind).toBe('clear');
    expect(fromWeatherCode(2).kind).toBe('cloudy');
    expect(fromWeatherCode(3).kind).toBe('cloudy');
  });

  it('안개, 비, 눈, 뇌우를 가른다', () => {
    expect(fromWeatherCode(45).kind).toBe('fog');
    expect(fromWeatherCode(51).kind).toBe('rain');
    expect(fromWeatherCode(63).kind).toBe('rain');
    expect(fromWeatherCode(81).kind).toBe('rain');
    expect(fromWeatherCode(71).kind).toBe('snow');
    expect(fromWeatherCode(86).kind).toBe('snow');
    expect(fromWeatherCode(95).kind).toBe('storm');
    expect(fromWeatherCode(99).kind).toBe('storm');
  });

  it('세게 내릴수록 세기가 크다', () => {
    expect(fromWeatherCode(61).intensity).toBeLessThan(fromWeatherCode(63).intensity);
    expect(fromWeatherCode(63).intensity).toBeLessThan(fromWeatherCode(65).intensity);
    expect(fromWeatherCode(71).intensity).toBeLessThan(fromWeatherCode(75).intensity);
    expect(fromWeatherCode(0).intensity).toBe(0);
  });

  it('모르는 코드는 흐림으로 둔다', () => {
    expect(fromWeatherCode(1234)).toEqual({ kind: 'cloudy', intensity: 0 });
  });
});

describe('toWeather', () => {
  it('응답을 장면이 쓰는 값으로 바꾼다', () => {
    const weather = toWeather(
      response({
        time: '2026-12-27T15:15',
        temperature_2m: -3.9,
        weather_code: 71,
        cloud_cover: 91,
        wind_speed_10m: 2.32,
      }),
    );
    expect(weather).toEqual({
      live: true,
      place: WEATHER_PLACE.name,
      kind: 'snow',
      temperature: -3.9,
      cloud: 0.91,
      wind: 2.32,
      intensity: 0.4,
      observedAt: '2026-12-27T15:15',
    });
  });

  it('비가 오는데 구름이 없다고 오면 구름을 채운다', () => {
    const weather = toWeather(response({ weather_code: 63, cloud_cover: 5 }));
    expect(weather.cloud).toBeGreaterThanOrEqual(0.75);
  });

  it('값이 범위를 벗어나면 잘라 낸다', () => {
    expect(toWeather(response({ weather_code: 0, cloud_cover: 250 })).cloud).toBe(1);
    expect(toWeather(response({ weather_code: 0, wind_speed_10m: -4 })).wind).toBe(0);
  });

  it('모양이 다른 응답에는 기본값을 돌려준다', () => {
    expect(toWeather(null)).toBe(FALLBACK_WEATHER);
    expect(toWeather({})).toBe(FALLBACK_WEATHER);
    expect(toWeather(response({ weather_code: '71' }))).toBe(FALLBACK_WEATHER);
    expect(toWeather({ error: true, reason: 'bad request' })).toBe(FALLBACK_WEATHER);
  });
});

describe('weatherUrl', () => {
  it('정해 둔 곳의 현재 날씨를 초속 미터 단위로 요청한다', () => {
    const url = new URL(weatherUrl());
    expect(url.origin).toBe('https://api.open-meteo.com');
    expect(url.searchParams.get('latitude')).toBe(String(WEATHER_PLACE.latitude));
    expect(url.searchParams.get('longitude')).toBe(String(WEATHER_PLACE.longitude));
    expect(url.searchParams.get('wind_speed_unit')).toBe('ms');
    expect(url.searchParams.get('current')).toContain('weather_code');
  });
});
