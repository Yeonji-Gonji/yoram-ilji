import '@/assets/styles/globals.css';
import AppProvider from '@/components/AppProvider';
import Header from '@/components/common/Header';
import RouteChangeLoader from '@/components/common/RouteChangeLoader';
import CursorTrail from '@/components/effects/CursorTrail';
import { appConfig } from '@/lib/config';
import {
  generatePersonJsonLd,
  generateWebsiteJsonLd,
  siteConfig,
} from '@/lib/seo';
import { GoogleTagManager } from '@next/third-parties/google';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import 'swiper/css';
import 'swiper/css/effect-coverflow';

const GTM_ID = appConfig.analytics.gtmId;

/**
 * GTM은 운영 배포에서만 싣는다.
 * 로컬 개발과 Vercel 프리뷰 트래픽이 같은 GA4 속성에 쌓이면
 * 조회수(src/lib/analytics.ts)와 리포트가 함께 부풀려진다.
 */
const isProductionAnalytics =
  process.env.NODE_ENV === 'production' &&
  (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'production');

/**
 * Pretendard 가변 폰트를 리포지토리에서 직접 서빙한다.
 * CDN 링크를 쓰면 외부 도메인 왕복이 렌더를 막고 CSP에 외부 출처를 열어야 한다.
 */
const pretendard = localFont({
  src: '../assets/fonts/PretendardVariable.woff2',
  display: 'swap',
  weight: '45 920',
  variable: '--font-pretendard-local',
});

/** JSON-LD 안의 '<'를 이스케이프해 script 태그가 조기에 닫히지 않게 한다. */
const toJsonLdHtml = (data: object) =>
  JSON.stringify(data).replace(/</g, '\\u003c');

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: siteConfig.themeColor },
    { media: '(prefers-color-scheme: dark)', color: '#1a1a1a' },
  ],
  colorScheme: 'dark light',
};

export const metadata: Metadata = {
  title: {
    default: siteConfig.name,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: siteConfig.keywords,
  metadataBase: new URL(siteConfig.url),
  alternates: {
    canonical: '/',
    languages: {
      'ko-KR': '/',
    },
    types: {
      'application/rss+xml': '/feed.xml',
    },
  },
  openGraph: {
    title: siteConfig.name,
    description: siteConfig.description,
    url: siteConfig.url,
    siteName: siteConfig.name,
    locale: siteConfig.locale,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: siteConfig.name,
    description: siteConfig.description,
    creator: `@${siteConfig.author.name}`,
  },
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      noimageindex: false,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  authors: [{ name: siteConfig.author.name, url: siteConfig.author.url }],
  creator: siteConfig.author.name,
  publisher: siteConfig.name,
  category: 'technology',
  classification: 'Blog',
  // next.config.ts 의 Referrer-Policy 응답 헤더와 같은 값을 유지한다
  referrer: 'strict-origin-when-cross-origin',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  icons: {
    icon: [{ url: '/favicon.ico', sizes: 'any' }],
  },
  manifest: '/manifest.json',
  verification: {
    google: siteConfig.verification.google,
    other: {
      'naver-site-verification': siteConfig.verification.naver,
    },
  },
  other: {
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'black-translucent',
    'apple-mobile-web-app-title': siteConfig.name,
  },
};

const websiteJsonLd = generateWebsiteJsonLd();
const personJsonLd = generatePersonJsonLd();

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className={pretendard.variable} suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLdHtml(websiteJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLdHtml(personJsonLd) }}
        />
        {isProductionAnalytics && <GoogleTagManager gtmId={GTM_ID} />}
      </head>
      <body>
        {/* Google Tag Manager (noscript) */}
        {isProductionAnalytics && (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
              height="0"
              width="0"
              style={{ display: 'none', visibility: 'hidden' }}
            />
          </noscript>
        )}
        {/* End Google Tag Manager (noscript) */}
        <AppProvider>
          <CursorTrail />
          <RouteChangeLoader />
          <Header />
          <main className="min-h-screen">{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
