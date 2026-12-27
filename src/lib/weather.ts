/**
 * 행성의 날씨. 사이트 주인이 있는 곳의 지금 날씨를 받아 장면이 쓰기 좋은 값으로 바꿉니다.
 *
 * 원본은 Open-Meteo(https://open-meteo.com)의 현재 날씨이고 API 키가 필요 없습니다.
 * 무료 이용 조건은 비상업 용도, 하루 1만 건 미만, 출처 표시(CC BY 4.0)입니다.
 * 운영 CSP가 브라우저의 외부 연결을 막으므로 서버(src/app/api/weather/route.ts)에서만 부릅니다.
 */

export type WeatherKind = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';

export interface Weather {
  /** 실제로 받아온 값이면 참, 받지 못해 기본값을 쓰면 거짓 */
  live: boolean;
  place: string;
  kind: WeatherKind;
  /** 기온(섭씨). 받지 못했으면 null */
  temperature: number | null;
  /** 구름이 하늘을 덮은 정도(0 이상 1 이하) */
  cloud: number;
  /** 바람(초속 미터) */
  wind: number;
  /** 비나 눈의 세기(0 이상 1 이하). 내리지 않으면 0 */
  intensity: number;
  /** 관측 시각(그 지역 시각, ISO 형식). 받지 못했으면 null */
  observedAt: string | null;
}

/** 날씨를 따를 곳. 다른 곳으로 바꾸려면 이 값만 고칩니다. */
export const WEATHER_PLACE = {
  name: '서울',
  latitude: 37.5665,
  longitude: 126.978,
  timezone: 'Asia/Seoul',
} as const;

export const WEATHER_SOURCE = { name: 'Open-Meteo', url: 'https://open-meteo.com/' } as const;

export const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: '맑음',
  cloudy: '흐림',
  fog: '안개',
  rain: '비',
  snow: '눈',
  storm: '뇌우',
};

/** 날씨를 받지 못했을 때 쓰는 값. 사이트는 맑은 날로 그대로 보입니다. */
export const FALLBACK_WEATHER: Weather = {
  live: false,
  place: WEATHER_PLACE.name,
  kind: 'clear',
  temperature: null,
  cloud: 0.2,
  wind: 2,
  intensity: 0,
  observedAt: null,
};

export function weatherUrl(): string {
  const params = new URLSearchParams({
    latitude: String(WEATHER_PLACE.latitude),
    longitude: String(WEATHER_PLACE.longitude),
    current: 'temperature_2m,weather_code,cloud_cover,wind_speed_10m,precipitation',
    wind_speed_unit: 'ms',
    timezone: WEATHER_PLACE.timezone,
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

/**
 * WMO 날씨 코드를 날씨 종류와 세기로 바꿉니다.
 * 코드 표: https://open-meteo.com/en/docs (WMO Weather interpretation codes)
 */
export function fromWeatherCode(code: number): { kind: WeatherKind; intensity: number } {
  if (code === 0 || code === 1) return { kind: 'clear', intensity: 0 };
  if (code === 2 || code === 3) return { kind: 'cloudy', intensity: 0 };
  if (code === 45 || code === 48) return { kind: 'fog', intensity: 0 };
  // 이슬비(51~57)
  if (code >= 51 && code <= 57) return { kind: 'rain', intensity: code >= 55 ? 0.45 : code >= 53 ? 0.35 : 0.25 };
  // 비(61~65), 어는 비(66, 67)
  if (code >= 61 && code <= 67) return { kind: 'rain', intensity: code === 61 ? 0.45 : code === 63 || code === 66 ? 0.7 : 1 };
  // 눈(71~75), 싸락눈(77)
  if (code >= 71 && code <= 77) return { kind: 'snow', intensity: code === 75 ? 1 : code === 73 ? 0.7 : 0.4 };
  // 소나기(80~82)
  if (code >= 80 && code <= 82) return { kind: 'rain', intensity: code === 80 ? 0.5 : code === 81 ? 0.75 : 1 };
  // 소낙눈(85, 86)
  if (code === 85 || code === 86) return { kind: 'snow', intensity: code === 85 ? 0.6 : 1 };
  // 뇌우(95), 우박을 동반한 뇌우(96, 99)
  if (code >= 95 && code <= 99) return { kind: 'storm', intensity: code === 95 ? 0.8 : 1 };
  return { kind: 'cloudy', intensity: 0 };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** 비·눈·뇌우가 내리는데 구름이 없다고 오는 값을 막기 위한 종류별 구름 하한 */
const CLOUD_FLOOR: Record<WeatherKind, number> = {
  clear: 0,
  cloudy: 0.5,
  fog: 0.5,
  rain: 0.75,
  snow: 0.7,
  storm: 0.95,
};

/** Open-Meteo 응답을 장면이 쓰는 값으로 바꿉니다. 모양이 다르면 기본값을 돌려줍니다. */
export function toWeather(raw: unknown): Weather {
  const current =
    typeof raw === 'object' && raw !== null ? (raw as { current?: unknown }).current : null;
  if (typeof current !== 'object' || current === null) return FALLBACK_WEATHER;
  const fields = current as Record<string, unknown>;
  const code = finite(fields.weather_code);
  if (code === null) return FALLBACK_WEATHER;

  const { kind, intensity } = fromWeatherCode(code);
  const cover = finite(fields.cloud_cover);
  return {
    live: true,
    place: WEATHER_PLACE.name,
    kind,
    temperature: finite(fields.temperature_2m),
    cloud: Math.max(CLOUD_FLOOR[kind], clamp01((cover ?? 50) / 100)),
    wind: Math.max(0, finite(fields.wind_speed_10m) ?? 2),
    intensity,
    observedAt: typeof fields.time === 'string' ? fields.time : null,
  };
}

/** 시안에서 날씨를 바꿔 보기 위한 종류별 대표값 */
export function sampleWeather(kind: WeatherKind): Weather {
  const samples: Record<WeatherKind, Pick<Weather, 'cloud' | 'wind' | 'intensity' | 'temperature'>> = {
    clear: { cloud: 0.1, wind: 2, intensity: 0, temperature: 21 },
    cloudy: { cloud: 0.85, wind: 4, intensity: 0, temperature: 16 },
    fog: { cloud: 0.6, wind: 1, intensity: 0, temperature: 9 },
    rain: { cloud: 0.95, wind: 6, intensity: 0.7, temperature: 13 },
    snow: { cloud: 0.9, wind: 2, intensity: 0.7, temperature: -3 },
    storm: { cloud: 1, wind: 11, intensity: 1, temperature: 18 },
  };
  return { live: false, place: WEATHER_PLACE.name, kind, observedAt: null, ...samples[kind] };
}
