import type { NextConfig } from 'next';

const isDevelopment = process.env.NODE_ENV !== 'production';

/**
 * 콘텐츠 보안 정책.
 * Next.js App Router(인라인 부트스트랩 스크립트), Tailwind·HeroUI(인라인 스타일),
 * Three.js WebGL(blob 워커·data URI 텍스처), GTM/GA4, 외부 블로그 커버 이미지가
 * 모두 동작하는 최소 범위로 잡았다.
 * 개발 모드는 Turbopack HMR이 eval을 쓰므로 'unsafe-eval'을 더한다.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ''} https://www.googletagmanager.com https://www.google-analytics.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com",
  "frame-src 'self' https://www.googletagmanager.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

const nextConfig: NextConfig = {
  // 페이지 하나가 Notion 429 대기(notion.client.ts 의 빌드용 REQUEST_TIMEOUT_MS)를 넘길 수 있도록 기본값 60초보다 길게 둔다.
  staticPageGenerationTimeout: 600,
  // 블로그 정적 생성 시 Notion API 429 방지: 워커를 하나로 묶어(src/services/notion.client.ts 의 요청 간격 제한이
  // 프로세스 단위라서) 전체 요청 속도를 한도 아래로 유지하고, 실패한 페이지는 재시도한다.
  // 포트폴리오는 Git 정본이라 외부 호출이 없다(docs/adr/ADR-0002).
  experimental: {
    staticGenerationMinPagesPerWorker: 10_000,
    staticGenerationMaxConcurrency: 4,
    staticGenerationRetryCount: 2,
  },
  // 이미지 최적화 - SEO 성능에 중요
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'prod-files-secure.s3.us-west-2.amazonaws.com',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'blog.kakaocdn.net',
      },
      {
        protocol: 'https',
        hostname: 'velog.velcdn.com',
      },
      {
        protocol: 'https',
        hostname: 'www.notion.so',
      },
      {
        protocol: 'https',
        hostname: 'app.notion.com',
      },
    ],
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },
  // SEO 최적화를 위한 헤더 설정
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
          {
            key: 'Content-Security-Policy',
            value: contentSecurityPolicy,
          },
        ],
      },
      {
        source: '/sitemap.xml',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/robots.txt',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400',
          },
        ],
      },
    ];
  },
  // 공개된 구 포트폴리오 주소의 유입과 색인을 현재 주소로 넘긴다.
  // `:path*`는 글 주소와 그 아래 이미지 주소(커버)를 함께 넘긴다.
  // 실결제 장애 대응 글은 프로덕트 웹 글에 합쳤으므로 그 글로 보낸다.
  async redirects() {
    return [
      {
        source: '/portfolio/cafe24-ai-chatbot',
        destination: '/portfolio/ai-agent-embed-sdk',
        permanent: true,
      },
      {
        source: '/portfolio/voidx-addon-sdk/:path*',
        destination: '/portfolio/ai-agent-embed-sdk/:path*',
        permanent: true,
      },
      {
        source: '/portfolio/voidx-main-web/:path*',
        destination: '/portfolio/ai-agent-saas-web/:path*',
        permanent: true,
      },
      {
        source: '/portfolio/voidx-payment/:path*',
        destination: '/portfolio/ai-agent-saas-web/:path*',
        permanent: true,
      },
      {
        source: '/portfolio/doctor-friends/:path*',
        destination: '/portfolio/korean-medicine-clinic-web/:path*',
        permanent: true,
      },
    ];
  },
  // 페이지 압축 활성화
  compress: true,
  // Turbopack 설정
  turbopack: {
    rules: {
      '*.glsl': {
        loaders: ['raw-loader'],
        as: '*.js',
      },
      '*.vert': {
        loaders: ['raw-loader'],
        as: '*.js',
      },
      '*.frag': {
        loaders: ['raw-loader'],
        as: '*.js',
      },
    },
  },
};

export default nextConfig;
