import { FALLBACK_WEATHER, toWeather, weatherUrl } from '@/lib/weather';
import { NextResponse } from 'next/server';

/**
 * 행성의 날씨. 방문자마다 외부 API 를 부르지 않도록 15분마다 한 번만 다시 받습니다.
 * 받지 못하면 기본값(맑음)을 돌려주므로 화면은 날씨 없이도 그대로 보입니다.
 */
export const revalidate = 900;

export async function GET() {
  try {
    const response = await fetch(weatherUrl(), { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`weather responded ${response.status}`);
    return NextResponse.json(toWeather(await response.json()));
  } catch (error) {
    console.error('[weather] 날씨를 받지 못해 기본값을 돌려줍니다.', error);
    return NextResponse.json(FALLBACK_WEATHER);
  }
}
