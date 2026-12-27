# yoram-ilji

개인 포트폴리오와 기술 블로그 `https://codaloft.com`의 소스입니다. 목표와 기술 스택은 [docs/PROJECT.md](docs/PROJECT.md), 진행 상황은 GitHub Issues에서 관리합니다.

## 개발 환경

```bash
pnpm install
pnpm dev          # lint 후 http://localhost:3000
```

pnpm 버전은 `package.json`의 `packageManager`(`pnpm@10.34.9`)로 고정하고 CI도 같은 값을 사용합니다. 전역 pnpm 11 환경에서도 이 버전으로 전환해 실행합니다.

서버 전용 시크릿은 `.env.local`(또는 `.env`, `.gitignore`로 커밋 제외)에 두고 운영 값은 Vercel에 등록합니다.

```bash
NOTION_API_KEY=<Notion 통합 시크릿>
GMAIL_APP_PASSWORD=<연락 폼 발신용 Gmail 앱 비밀번호>
GOOGLE_PRIVATE_KEY=<GA4 Data API 서비스 계정 private_key>
```

| 키 | 역할 | 없을 때 |
| --- | --- | --- |
| `NOTION_API_KEY` | 블로그 조회 | 블로그 페이지 빌드 실패(포트폴리오는 영향 없음) |
| `GMAIL_APP_PASSWORD` | `/api/send-email` 발신(연락 폼) | 메일 발송 실패 |
| `GOOGLE_PRIVATE_KEY` | GA4 Data API 서비스 계정 키 | 조회수 등 GA 데이터 비표시 |

공개 상수(사이트 URL·연락 메일·Notion 블로그 데이터소스 ID·GTM/GA ID)는 env가 아니라 `src/lib/config.ts` 한 곳에서 관리합니다.

## 스크립트

| 명령 | 설명 |
| --- | --- |
| `pnpm dev` | lint 후 개발 서버 실행 |
| `pnpm lint` | ESLint 검사 |
| `pnpm exec tsc --noEmit` | TypeScript 타입 검사 |
| `pnpm test` | vitest 단위테스트(`src/**/*.test.ts`) |
| `pnpm build` | 프로덕션 빌드(Notion API 호출, 429를 받으면 기다렸다가 이어서 진행) |

## CI/CD

- **CI**: `.github/workflows/ci.yml`에서 `lint` → `typecheck` → `test`를 실행합니다. PR은 문서 전용 변경을 포함해 모두 `verify` 체크가 필수이며, `main` 푸시에서는 문서 전용 변경을 제외합니다. 빌드는 Notion 키가 필요해 Vercel 빌드가 최종 게이트입니다.
- **배포**: Vercel Git 연동으로 운영합니다. `main` 머지가 곧 운영 배포이므로 브랜치 → PR → `verify`·Vercel 프리뷰 통과 → 머지 순으로 진행합니다.
- **배포 후 확인**: `https://codaloft.com` 200 응답, `/zzz-nonexistent-control` 404 응답(soft-404 아님, 2026-12-21 확인), `Content-Security-Policy`·`Permissions-Policy` 응답 헤더, `/sitemap.xml`·`/feed.xml`·`/llms.txt` 갱신 및 홈·블로그·포트폴리오 렌더를 확인합니다.

## 모듈 지도

| 영역 | 경로 / 모듈 | 역할 및 고정 규칙 |
| --- | --- | --- |
| 홈 | `src/app/page.tsx`, `src/components/planet/`, `src/app/api/weather`, `src/lib/weather.ts` | 3D 행성 화면(`react-three-fiber`, 지형·건물·캐릭터 모두 코드로 생성). 프로필·포트폴리오·블로그는 이 화면에 그리지 않고 링크로만 연결. 프로젝트 구역에 올릴 글은 포트폴리오 파일의 `planet` 값이 결정. 날씨는 `api/weather`가 받아 장면에 반영 |
| 블로그 | `src/app/(content)/blog/`, `src/components/blog/`, `src/services/notion.api.ts`·`notion.client.ts` | Notion 데이터소스 커서 페이지네이션 전수 조회. 목록은 `?search=` 검색과 전체 글 SSR 링크 노출을 지원하며, `sitemap.xml`·`feed.xml`·`llms.txt`도 같은 소스(1시간 재검증)를 사용 |
| 포트폴리오 | `src/app/(content)/portfolio/`, `src/components/portfolio/`, `src/content/portfolio/`, `src/services/portfolio.api.ts`, `src/types/portfolio.type.ts` | 리포 안 정본 + `public/portfolio/` 이미지. 조회는 `portfolio.api.ts` 한 곳(외부 호출 없음). 목록 카테고리(`?category=`)는 클라이언트 동기화로 ISR 캐시 유지 |
| 프로필 | `src/app/(content)/profile/` | 공개 프로필만 제공. 이력서 본문·PDF는 두지 않음 |
| CBT 퀴즈 | `src/app/(content)/quiz/`(`exam`·`practice`·`review`), `src/lib/quiz/`, `src/data/quiz/*.json` | `noindex, nofollow` 및 자기 경로 canonical. 오답 노트·풀이 기록은 문제 ID로 localStorage에 저장하므로 ID 중복 금지(테스트 검사). 기출 원본은 `past.json` 하나이며 회차별로 분할 사용 |
| API 라우트 | `src/app/api/notion-image`, `src/app/api/send-email` | 이미지 프록시(UUID 검증·공개 확인·MIME/크기/타임아웃 제한), 연락 메일 발신. 연락 폼 입력 검증·HTML 이스케이프·길이 상한·Origin 검증·IP 레이트 리밋·허니팟은 `src/lib/contact-email.ts` 한 곳에서 관리 |
| 계측 | `src/lib/analytics.ts`, `src/app/layout.tsx` | GTM은 프로덕션 운영 배포에서만 로드. GA4 Data API 조회수 집계는 운영 호스트(`codaloft.com`·`www.codaloft.com`, 예전 도메인 `yoramilji.kr`·`www.yoramilji.kr`)만 필터링 |
| SEO·메타 | `src/lib/seo.ts`, `src/app/sitemap.ts`·`robots.ts`·`feed.xml`·`llms.txt`·`opengraph-image.tsx` | `BlogPosting`·`Person` 통합 엔티티·`CreativeWork` JSON-LD(`safeJsonLd` `<` 이스케이프), 동적 OG. 기준 URL은 `config.ts` |
| 보안·폰트·리다이렉트 | `next.config.ts`, `src/app/layout.tsx`, `src/assets/fonts/PretendardVariable.woff2` | CSP·`Permissions-Policy`·`Referrer-Policy` 응답 헤더, `next/font/local` 자체 폰트 서빙, 구 포트폴리오 영구 리다이렉트 |
| 설정 단일 출처 | `src/lib/config.ts` | 공개 상수 전부. 시크릿만 env |

## 운영 함정

근거와 세부 동작은 각 파일 머리 주석에 있습니다.

- **Notion API 한도와 100건 페이지네이션**: 빌드는 `src/services/notion.client.ts`의 간격 제한·재시도와 정적 생성 워커 1개로 통합당 3 req/s 한도 아래를 유지합니다(`docs/adr/ADR-0001`). 429를 받으면 `retry-after` 동안 모든 Notion 요청을 함께 멈춥니다. 블로그 상세는 최근 30개만 빌드에서 만들고 나머지는 첫 요청 때 만들어 캐시합니다. 빌드 중 글 목록 조회가 실패하면 글이 빠진 채 배포되지 않도록 빌드를 실패시킵니다. Notion 1회 쿼리 상한이 100건이므로 목록 조회는 반드시 `queryAllDataSourcePages`(`src/services/notion.api.ts`)를 통해 `has_more`·`next_cursor`를 끝까지 순회하며, Notion 클라이언트를 따로 만들지 않습니다.
- **블로그 글 공개 기준 = `발행` 체크박스**: 글을 ID로 여는 모든 경로(상세 `/blog/[id]`·`generateMetadata`·`opengraph-image`·`/api/notion-image`의 `cover` 및 `block`)는 쿼리 필터가 걸리지 않으므로 `getPost` 대신 `getPublishedPost`(`src/services/notion.api.ts`)를 사용합니다. 판별은 `src/lib/blog-post-visibility.ts` 한 곳에 두고, 미발행·없는 ID·형식이 틀린 ID는 404를 반환합니다. 한도 초과·5xx는 404로 바꾸지 않아 재검증 중 일시 장애로 발행 글이 404로 캐시되는 일을 막습니다.
- **Notion 이미지 프록시 제약**: Notion S3 임시 URL은 만료되므로 `/api/notion-image` 프록시를 거치고 직접 URL을 캐시하지 않습니다. 페이지 밖에서 읽히는 커버(`og:image`·`twitter:image`·JSON-LD)는 `getShareableCoverUrl`로 프록시 절대 URL을 사용합니다. `type=block`은 `pageId`와 `blockId`를 함께 넘겨 공개 여부와 최상위 블록 소속을 검증하며, 업스트림은 `https:`와 래스터 이미지 5종(`jpeg`·`png`·`webp`·`gif`·`avif`), 10MB, 10초 타임아웃만 허용합니다. 포트폴리오는 이 프록시를 쓰지 않습니다.
- **`useSearchParams`와 SSR·ISR 경계**: `/blog`(`?search=`)와 `/portfolio`(`?category=`)에서 서버 `searchParams`를 읽으면 ISR 캐시가 해제(`no-store`)되고, 목록 전체를 `<Suspense>`로 감싸면 초기 HTML에서 링크가 사라집니다. `useSearchParams`만 읽는 최소 컴포넌트(`SearchParamsSync`, `CategoryParamsSync`)만 `<Suspense>`로 감싸는 구조를 유지합니다.
- **CSP와 자체 폰트 서빙**: `next.config.ts`의 `Content-Security-Policy`는 외부 폰트 CDN을 열지 않고 `src/assets/fonts/PretendardVariable.woff2`를 `next/font/local`로 서빙합니다. 외부 스크립트·API·폰트 도메인을 추가할 때는 `next.config.ts`의 CSP 디렉티브를 함께 갱신해야 합니다.
- **연락 폼 보호 장치**: `/api/send-email`은 프로덕션 Origin 검증, IP당 10분 5회 인메모리 레이트 리밋(429 + `Retry-After`), 숨김 허니팟 필드(`website`)를 적용합니다. 서버리스 인스턴스가 분산되면 인메모리 창은 인스턴스 단위로 동작하므로 강한 차단이 필요하면 Vercel Firewall 규칙을 함께 사용합니다.
- **포트폴리오 케이스 추가·변경**: `src/content/portfolio/<slug>.ts`를 작성해 `index.ts` 배열에 넣습니다(배열 순서 = 노출 순서 = 이전·다음 순서). 이미지는 `public/portfolio/<slug>/`에 webp로 두고 가로 1600px를 넘기지 않습니다(이미지 경로 존재는 테스트가 검사). 공개된 슬러그를 바꾸거나 통합할 때는 `next.config.ts`의 `redirects()`에 영구 리다이렉트를 추가합니다.

## 주의

공개 리포지토리입니다. 커밋 전 이력서·지원서·개인 연락처 같은 민감 자료가 섞이지 않았는지 확인합니다. 한 번 push된 파일은 삭제 커밋만으로 히스토리에서 사라지지 않습니다.
