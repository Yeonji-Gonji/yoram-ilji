/**
 * Notion SDK 클라이언트 단일 인스턴스.
 *
 * Notion 공개 API 평균 한도는 통합(integration)당 초당 3요청이다. 빌드의 정적 생성이 이 한도를 넘으면
 * 429(rate_limited)로 프리렌더가 중단되므로 SDK 의 fetch 를 바꿔 프로세스 전체에서
 *   1) 요청 시작 간격을 MIN_INTERVAL_MS 이상으로 띄우고(직렬 스케줄러)
 *   2) 429 를 받으면 retry-after 동안 모든 요청을 함께 멈추고
 *   3) 응답이 없는 시도는 ATTEMPT_TIMEOUT_MS 에 취소해 다시 시도하고
 *   4) SDK 가 이미 시간 초과로 포기한 요청은 더 보내지 않는다.
 * 재시도는 여기서만 한다(SDK 재시도는 끔). 간격 제한은 프로세스마다 따로 적용되므로 next.config 의
 * staticGenerationMinPagesPerWorker 로 정적 생성 워커를 하나로 묶는다.
 */
import { isBuildPhase } from '@/lib/build-phase';
import { Client } from '@notionhq/client';
import type {
  SupportedFetch,
  SupportedRequestInit,
  SupportedResponse,
} from '@notionhq/client/build/src/fetch-types';

const MIN_INTERVAL_MS = 350; // ≈ 2.9 req/s
const MAX_ATTEMPTS = 6;
const MAX_WAIT_MS = 70_000; // Notion retry-after 는 보통 수십 초
const ATTEMPT_TIMEOUT_MS = 20_000;
// 요청 하나의 전체 제한(줄 서기·대기·재시도 포함). 빌드는 429 대기를 넘기도록 길게 잡고,
// 방문자가 기다리는 운영 중에는 SDK 기본값을 쓴다. 빌드 값은 next.config 의 staticPageGenerationTimeout 보다 짧아야 한다.
const REQUEST_TIMEOUT_MS = isBuildPhase() ? 480_000 : 60_000;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let lastStartedAt = 0;
let pausedUntil = 0;
let queue: Promise<void> = Promise.resolve();

/**
 * 직렬 스케줄러: 앞 요청 시작 시각 + MIN_INTERVAL_MS 와 전체 대기가 모두 지나야 다음 요청을 내보낸다.
 * 줄 서는 사이 deadline 이 지난 요청은 자리를 쓰지 않고 오류로 끝낸다.
 */
function nextSlot(deadline: number): Promise<void> {
  const mine = queue.then(async () => {
    for (;;) {
      const now = Date.now();
      if (now >= deadline) throw new Error('Notion 요청 제한 시간 초과');
      const readyAt = Math.max(lastStartedAt + MIN_INTERVAL_MS, pausedUntil);
      if (readyAt <= now) break;
      // 자는 동안 다른 응답이 전체 대기를 늘릴 수 있어 깨어나면 다시 계산한다.
      await sleep(Math.min(readyAt, deadline) - now);
    }
    lastStartedAt = Date.now();
  });
  queue = mine.catch(() => undefined);
  return mine;
}

function retryDelayMs(res: SupportedResponse | undefined, attempt: number): number {
  const headers = res?.headers as { get?: (k: string) => string | null } | undefined;
  const retryAfter = Number(headers?.get?.('retry-after'));
  const fromHeader = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 0;
  const backoff = Math.min(1000 * 2 ** attempt, 30_000);
  return Math.min(Math.max(fromHeader, backoff), MAX_WAIT_MS);
}

const throttledFetch: SupportedFetch = async (url, init?: SupportedRequestInit) => {
  const deadline = Date.now() + REQUEST_TIMEOUT_MS;
  for (let attempt = 1; ; attempt++) {
    await nextSlot(deadline);
    let res: SupportedResponse | undefined;
    try {
      res = await fetch(url, {
        ...(init as RequestInit),
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
    } catch (error) {
      const delay = retryDelayMs(undefined, attempt);
      if (attempt >= MAX_ATTEMPTS || Date.now() + delay >= deadline) throw error;
      console.warn(`[notion] 네트워크 오류, ${delay}ms 후 재시도 ${attempt}/${MAX_ATTEMPTS}`);
      await sleep(delay);
      continue;
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable) return res;
    const delay = retryDelayMs(res, attempt);
    if (res.status === 429) pausedUntil = Math.max(pausedUntil, Date.now() + delay);
    if (attempt >= MAX_ATTEMPTS || Date.now() + delay >= deadline) return res;
    console.warn(`[notion] HTTP ${res.status}, ${delay}ms 후 재시도 ${attempt}/${MAX_ATTEMPTS}`);
    await res.text().catch(() => undefined); // 연결 반환
    // 429 는 nextSlot 이 전체 대기로 기다린다.
    if (res.status !== 429) await sleep(delay);
  }
};

export const notion = new Client({
  auth: process.env.NOTION_API_KEY,
  fetch: throttledFetch,
  timeoutMs: REQUEST_TIMEOUT_MS,
  retry: false,
});
