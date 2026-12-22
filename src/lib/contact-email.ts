/**
 * 연락 폼(`/api/send-email`) 입력 검증, 메일 HTML 이스케이프, 요청 차단 판정.
 *
 * 서버 라우트와 클라이언트 폼(maxLength)이 같은 상한을 쓰도록 여기 한 곳에서 관리한다.
 * 서버 전용 의존성(nodemailer 등)을 import 하지 않는다(클라이언트 번들에 들어간다).
 * 라우트 파일(`route.ts`)은 Next.js 가 허용하는 이름만 export 할 수 있어,
 * 출처 판정과 레이트 리밋도 순수 함수로 여기에 둔다.
 */

/** 필드별 최대 글자 수. 이메일 254자는 SMTP 주소 길이 상한(RFC 5321). */
export const CONTACT_MAX_LENGTH = {
  name: 200,
  email: 254,
  subject: 200,
  message: 5000,
} as const;

export type ContactField = keyof typeof CONTACT_MAX_LENGTH;
export type ContactInput = Record<ContactField, string>;

const FIELD_LABEL: Record<ContactField, string> = {
  name: '이름은',
  email: '이메일은',
  subject: '제목은',
  message: '메시지는',
};

// 공백·@ 와 주소 목록 구분 문자(<>"(),;:[]\)를 막는다. replyTo 헤더에서 이름·다중 주소로 해석되지 않게 한다.
const EMAIL_PATTERN =
  /^[^\s@<>"(),;:[\]\\]+@[^\s@<>"(),;:[\]\\]+\.[^\s@<>"(),;:[\]\\]+$/;

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** HTML 본문·속성값에 넣을 문자열의 `&<>"'` 를 엔티티로 바꾼다. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/** 답장 버튼용 mailto 링크. 로컬·도메인 부분을 각각 인코딩해 `?cc=` 같은 파라미터 주입을 막는다. */
export function toMailtoHref(email: string): string {
  const at = email.lastIndexOf('@');
  return `mailto:${encodeURIComponent(email.slice(0, at))}@${encodeURIComponent(email.slice(at + 1))}`;
}

export type ContactValidation =
  { ok: true; input: ContactInput } | { ok: false; error: string };

/** 요청 본문(JSON 파싱 결과)을 검증한다. 실패 시 사용자에게 보여줄 메시지를 돌려준다. */
export function validateContactInput(body: unknown): ContactValidation {
  const fields = Object.keys(CONTACT_MAX_LENGTH) as ContactField[];
  const record = (
    typeof body === 'object' && body !== null ? body : {}
  ) as Partial<Record<ContactField, unknown>>;

  // 빈 값·누락·문자열이 아닌 값(객체·배열·숫자)은 모두 같은 안내로 거절한다.
  if (fields.some((f) => typeof record[f] !== 'string' || record[f] === '')) {
    return { ok: false, error: '모든 필드를 입력해주세요.' };
  }
  const input = record as ContactInput;

  for (const f of fields) {
    if (input[f].length > CONTACT_MAX_LENGTH[f]) {
      return {
        ok: false,
        error: `${FIELD_LABEL[f]} ${CONTACT_MAX_LENGTH[f]}자 이하로 입력해주세요.`,
      };
    }
  }

  if (!EMAIL_PATTERN.test(input.email)) {
    return { ok: false, error: '올바른 이메일 형식이 아닙니다.' };
  }

  return { ok: true, input };
}

/** 폼이 실제로 올라오는 운영 도메인. */
const ALLOWED_ORIGINS: readonly string[] = [
  'https://codaloft.com',
  'https://www.codaloft.com',
];

/** 개발·프리뷰에서 쓰는 로컬 출처. 포트는 고정하지 않는다. */
const LOCAL_ORIGIN_PATTERN =
  /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;

export interface ContactOriginInput {
  /** 요청의 `Origin` 헤더. 헤더가 없으면 null. */
  origin: string | null;
  /** 요청이 도착한 자기 출처(`request.nextUrl.origin`). */
  requestOrigin: string;
  /** 운영 배포 여부(`process.env.NODE_ENV === 'production'`). */
  isProduction: boolean;
}

/**
 * 연락 폼 POST 를 받아도 되는 출처인지 판정한다.
 *
 * 브라우저는 교차 출처 POST 에 `Origin` 을 반드시 붙이므로, 운영에서 헤더가 없는 요청은
 * 폼에서 온 것으로 보지 않고 거절한다. 개발·단위 테스트는 헤더 없이 라우트를 직접 부르므로
 * 비운영에서는 통과시킨다.
 */
export function isAllowedContactOrigin({
  origin,
  requestOrigin,
  isProduction,
}: ContactOriginInput): boolean {
  if (origin === null || origin === '') return !isProduction;
  if (origin === requestOrigin) return true;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  return !isProduction && LOCAL_ORIGIN_PATTERN.test(origin);
}

/**
 * 레이트 리밋 설정. 10분 창에서 같은 IP 로 5번까지 받는다.
 * `maxEntries` 는 서버 인스턴스 하나가 들고 있을 키 수 상한이다(메모리 누수 방지).
 */
export const CONTACT_RATE_LIMIT = {
  windowMs: 600_000,
  max: 5,
  maxEntries: 1000,
} as const;

/** 키별 요청 시각(ms) 목록. 인스턴스 메모리라 서버가 여럿이면 각자 센다. */
const rateLimitStore = new Map<string, number[]>();

export interface RateLimitResult {
  allowed: boolean;
  /** 다음 시도까지 기다릴 초(`Retry-After` 헤더 값). 통과한 요청은 0. */
  retryAfterSeconds: number;
}

/** 만료된 창을 비우고, 그래도 키가 상한을 넘으면 가장 오래된 키부터 버린다. */
function evictExpired(windowStart: number, incomingKey: string): void {
  for (const [key, stamps] of rateLimitStore) {
    const alive = stamps.filter((at) => at > windowStart);
    if (alive.length === 0) rateLimitStore.delete(key);
    else rateLimitStore.set(key, alive);
  }

  if (
    rateLimitStore.has(incomingKey) ||
    rateLimitStore.size < CONTACT_RATE_LIMIT.maxEntries
  ) {
    return;
  }

  let oldestKey: string | null = null;
  let oldestAt = Number.POSITIVE_INFINITY;
  for (const [key, stamps] of rateLimitStore) {
    if (stamps[0] < oldestAt) {
      oldestAt = stamps[0];
      oldestKey = key;
    }
  }
  if (oldestKey !== null) rateLimitStore.delete(oldestKey);
}

/** 요청 한 건을 창에 기록하고 통과 여부를 돌려준다. 초과한 요청은 기록하지 않는다. */
export function consumeContactRateLimit(
  key: string,
  now: number = Date.now(),
): RateLimitResult {
  evictExpired(now - CONTACT_RATE_LIMIT.windowMs, key);

  const stamps = rateLimitStore.get(key) ?? [];
  if (stamps.length >= CONTACT_RATE_LIMIT.max) {
    const waitMs = stamps[0] + CONTACT_RATE_LIMIT.windowMs - now;
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
    };
  }

  rateLimitStore.set(key, [...stamps, now]);
  return { allowed: true, retryAfterSeconds: 0 };
}

/** 테스트에서 창을 비운다. 운영 코드에서는 부르지 않는다. */
export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}

/**
 * 레이트 리밋 키로 쓸 클라이언트 IP.
 * 프록시를 거치면 `x-forwarded-for` 의 첫 번째 값이 원 요청자다.
 * 둘 다 없으면 같은 키(`unknown`)로 묶어 센다.
 */
export function contactRateLimitKey(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

/**
 * 봇 방지용 허니팟 필드명. 사람에게는 보이지 않으므로 값이 차 있으면 자동 제출로 본다.
 * 폼(`EmailModal`)과 라우트가 같은 이름을 쓰도록 여기서 정한다.
 */
export const CONTACT_HONEYPOT_FIELD = 'website';

/** 허니팟이 채워졌는지. 봇에게는 성공처럼 보이게 하고 발송만 건너뛴다. */
export function isHoneypotFilled(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const value = (body as Record<string, unknown>)[CONTACT_HONEYPOT_FIELD];
  return typeof value === 'string' && value.trim() !== '';
}
