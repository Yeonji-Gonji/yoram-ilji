import { beforeEach, describe, expect, it } from 'vitest';
import {
  CONTACT_MAX_LENGTH,
  CONTACT_RATE_LIMIT,
  consumeContactRateLimit,
  contactRateLimitKey,
  escapeHtml,
  isAllowedContactOrigin,
  isHoneypotFilled,
  resetRateLimitStore,
  toMailtoHref,
  validateContactInput,
} from './contact-email';

describe('escapeHtml', () => {
  it('&<>"\' 다섯 문자를 엔티티로 바꾼다', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });

  it('이미 엔티티처럼 보이는 입력도 글자 그대로 보이게 한 번만 이스케이프한다', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  it('한글·줄바꿈은 그대로 둔다', () => {
    expect(escapeHtml('안녕하세요\n두 번째 줄')).toBe('안녕하세요\n두 번째 줄');
  });
});

describe('toMailtoHref', () => {
  it('@ 는 남기고 로컬·도메인 부분의 URL 예약 문자를 인코딩한다', () => {
    expect(toMailtoHref('a+b@example.com')).toBe('mailto:a%2Bb@example.com');
    expect(toMailtoHref('x@example.com?bcc=y&body=z')).toBe(
      'mailto:x@example.com%3Fbcc%3Dy%26body%3Dz',
    );
  });
});

describe('validateContactInput', () => {
  const valid = {
    name: '홍길동',
    email: 'hong@example.com',
    subject: '문의',
    message: '내용',
  };

  it('정상 입력은 그대로 돌려준다', () => {
    expect(validateContactInput(valid)).toEqual({ ok: true, input: valid });
  });

  it('상한을 넘으면 필드 이름과 상한을 담은 안내를 준다', () => {
    const r = validateContactInput({
      ...valid,
      message: 'a'.repeat(CONTACT_MAX_LENGTH.message + 1),
    });
    expect(r).toEqual({
      ok: false,
      error: '메시지는 5000자 이하로 입력해주세요.',
    });
  });

  it.each([null, undefined, 'text', 1, []])(
    '객체가 아닌 본문(%j)은 필수 입력 안내',
    (body) => {
      expect(validateContactInput(body)).toEqual({
        ok: false,
        error: '모든 필드를 입력해주세요.',
      });
    },
  );
});

describe('isAllowedContactOrigin', () => {
  const check = (origin: string | null, isProduction: boolean) =>
    isAllowedContactOrigin({
      origin,
      requestOrigin: 'https://codaloft.com',
      isProduction,
    });

  it.each(['https://codaloft.com', 'https://www.codaloft.com'])(
    '운영 도메인(%s)은 운영에서도 허용한다',
    (origin) => {
      expect(check(origin, true)).toBe(true);
    },
  );

  it.each([
    'https://evil.example',
    'https://codaloft.com.evil.example',
    'http://codaloft.com',
    'https://yoramilji.kr',
    'null',
  ])('허용 목록 밖의 출처(%s)는 운영에서 거절한다', (origin) => {
    expect(check(origin, true)).toBe(false);
  });

  it('요청이 도착한 자기 출처는 허용한다', () => {
    expect(
      isAllowedContactOrigin({
        origin: 'https://preview.codaloft.com',
        requestOrigin: 'https://preview.codaloft.com',
        isProduction: true,
      }),
    ).toBe(true);
  });

  it.each([
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    'http://localhost',
  ])('로컬 출처(%s)는 비운영에서만 허용한다', (origin) => {
    expect(check(origin, false)).toBe(true);
    expect(check(origin, true)).toBe(false);
  });

  it.each([null, ''])(
    'origin 헤더가 없는 요청(%j)은 운영에서만 거절한다',
    (origin) => {
      expect(check(origin, false)).toBe(true);
      expect(check(origin, true)).toBe(false);
    },
  );
});

describe('consumeContactRateLimit', () => {
  const now = 1_700_000_000_000;

  beforeEach(() => {
    resetRateLimitStore();
  });

  it(`창 안에서 ${CONTACT_RATE_LIMIT.max}번까지 통과시킨다`, () => {
    for (let i = 0; i < CONTACT_RATE_LIMIT.max; i += 1) {
      expect(consumeContactRateLimit('a', now + i).allowed).toBe(true);
    }
    expect(consumeContactRateLimit('a', now + 10).allowed).toBe(false);
  });

  it('초과한 요청에는 남은 시간을 초 단위로 돌려준다', () => {
    for (let i = 0; i < CONTACT_RATE_LIMIT.max; i += 1) {
      consumeContactRateLimit('a', now);
    }

    const blocked = consumeContactRateLimit(
      'a',
      now + CONTACT_RATE_LIMIT.windowMs - 30_000,
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(30);
  });

  it('창이 지나면 다시 통과시키고 키를 비운다', () => {
    for (let i = 0; i < CONTACT_RATE_LIMIT.max; i += 1) {
      consumeContactRateLimit('a', now);
    }

    expect(
      consumeContactRateLimit('a', now + CONTACT_RATE_LIMIT.windowMs + 1)
        .allowed,
    ).toBe(true);
  });

  it('키마다 따로 센다', () => {
    for (let i = 0; i < CONTACT_RATE_LIMIT.max; i += 1) {
      consumeContactRateLimit('a', now);
    }
    expect(consumeContactRateLimit('b', now).allowed).toBe(true);
  });

  it(`키가 ${CONTACT_RATE_LIMIT.maxEntries}개를 넘으면 오래된 키부터 버린다`, () => {
    for (let i = 0; i < CONTACT_RATE_LIMIT.max; i += 1) {
      consumeContactRateLimit('oldest', now);
    }
    expect(consumeContactRateLimit('oldest', now).allowed).toBe(false);

    for (let i = 0; i < CONTACT_RATE_LIMIT.maxEntries; i += 1) {
      consumeContactRateLimit(`k${i}`, now + 1 + i);
    }

    // 밀려난 키는 기록이 사라져 창이 지나기 전에도 다시 통과한다.
    expect(consumeContactRateLimit('oldest', now + 2).allowed).toBe(true);
  });
});

describe('contactRateLimitKey', () => {
  it('x-forwarded-for 의 첫 번째 IP 를 쓴다', () => {
    const headers = new Headers({
      'x-forwarded-for': '203.0.113.1, 10.0.0.1',
      'x-real-ip': '10.0.0.1',
    });
    expect(contactRateLimitKey(headers)).toBe('203.0.113.1');
  });

  it('x-forwarded-for 가 없으면 x-real-ip 를 쓴다', () => {
    expect(
      contactRateLimitKey(new Headers({ 'x-real-ip': '203.0.113.2' })),
    ).toBe('203.0.113.2');
  });

  it('둘 다 없으면 unknown 으로 묶는다', () => {
    expect(contactRateLimitKey(new Headers())).toBe('unknown');
  });
});

describe('isHoneypotFilled', () => {
  it.each([
    ['빈 문자열', { website: '' }],
    ['공백만', { website: '   ' }],
    ['칸이 없는 본문', { name: '홍길동' }],
    ['문자열이 아닌 값', { website: 1 }],
    ['객체가 아닌 본문', null],
  ])('%s 은 사람이 보낸 것으로 본다', (_, body) => {
    expect(isHoneypotFilled(body)).toBe(false);
  });

  it('값이 차 있으면 자동 제출로 본다', () => {
    expect(isHoneypotFilled({ website: 'https://spam.example' })).toBe(true);
  });
});
