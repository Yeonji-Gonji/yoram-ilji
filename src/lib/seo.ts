import { Metadata } from 'next';
import { appConfig } from './config';

export const siteConfig = {
  name: '코다로프트',
  alternateName: 'Codaloft',
  description:
    '프론트엔드 개발자 준희의 기술 블로그입니다. React, Next.js, TypeScript 등 웹 개발 지식과 프로젝트 경험을 공유합니다.',
  url: appConfig.siteUrl,
  author: {
    name: 'MODAC',
    url: 'https://github.com/Yeonji-Gonji',
    email: appConfig.contactEmail,
  },
  locale: 'ko_KR',
  language: 'ko',
  themeColor: '#ff675b',
  keywords: [
    '프론트엔드',
    '개발자',
    '블로그',
    'React',
    'Next.js',
    'TypeScript',
    'JavaScript',
    '웹 개발',
    '포트폴리오',
    '기술 블로그',
    '코다로프트',
    'Codaloft',
    'MODAC',
  ],
  social: {
    github: 'https://github.com/Yeonji-Gonji',
  },
  verification: {
    google: 'UimLmElRI67QcT3q6TV1e69w7TLIEIapPPodlLsUk-k',
    naver: '6ea838eea3a76e335a02ba4a15e6bc54190674d6',
  },
};

/**
 * JSON-LD 를 <script> 안에 넣을 수 있는 문자열로 만든다.
 * 본문에 `</script>` 가 들어오면 스크립트가 거기서 끊기므로 `<` 를 유니코드로 피한다.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/**
 * 사이트 전체가 공유하는 사람 엔티티.
 * WebSite·ProfilePage·Article 의 작성자가 같은 사람으로 묶이도록 한 곳에서만 정의한다.
 */
const personEntity = {
  '@type': 'Person' as const,
  name: '김준희',
  alternateName: ['MODAC', '준희', 'JUNHEI KIM'],
  url: siteConfig.url,
  sameAs: [siteConfig.social.github],
  jobTitle: '프로덕트 엔지니어 · 프론트엔드 개발자',
  worksFor: {
    '@type': 'Organization' as const,
    name: '주식회사 업폴 (Upfall)',
  },
  knowsAbout: [
    'React',
    'Next.js',
    'TypeScript',
    'JavaScript',
    'AI Agent SDK',
    'SEO',
    'GEO',
    'Web Development',
    'Design System',
  ],
};

interface GenerateMetadataProps {
  title?: string;
  description?: string;
  image?: string | null;
  noIndex?: boolean;
  pathname?: string;
}

export function generateSeoMetadata({
  title,
  description,
  image,
  noIndex = false,
  pathname = '',
}: GenerateMetadataProps = {}): Metadata {
  // OG용 전체 제목. <title>은 루트 layout의 template(%s | 코다로프트)이 사이트명을
  // 붙이므로 여기서 붙이면 "… | 코다로프트 | 코다로프트"로 중복된다.
  const pageTitle = title ? `${title} | ${siteConfig.name}` : siteConfig.name;
  const pageDescription = description || siteConfig.description;
  const pageUrl = `${siteConfig.url}${pathname}`;

  return {
    ...(title ? { title } : {}),
    description: pageDescription,
    metadataBase: new URL(siteConfig.url),
    alternates: {
      canonical: pageUrl,
    },
    openGraph: {
      title: pageTitle,
      description: pageDescription,
      url: pageUrl,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
      type: 'website',
      // image 미지정 시 파일 컨벤션(opengraph-image.tsx) OG 이미지가 적용되도록
      // images 필드를 아예 넣지 않는다.
      ...(image
        ? {
            images: [
              {
                url: image,
                width: 1200,
                height: 630,
                alt: pageTitle,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: pageTitle,
      description: pageDescription,
      ...(image ? { images: [image] } : {}),
    },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true },
    authors: [{ name: siteConfig.author.name, url: siteConfig.author.url }],
  };
}

// 블로그 포스트용 JSON-LD 구조화 데이터 생성
export function generateArticleJsonLd({
  title,
  description,
  publishedTime,
  modifiedTime,
  author,
  image,
  url,
  category,
}: {
  title: string;
  description: string;
  publishedTime: string;
  modifiedTime?: string;
  author: string;
  image?: string | null;
  url: string;
  category?: string;
}) {
  return {
    '@context': 'https://schema.org',
    // 블로그 글이므로 Article 보다 구체적인 BlogPosting 으로 적는다.
    '@type': 'BlogPosting',
    headline: title,
    description: description,
    inLanguage: siteConfig.language,
    articleSection: category || undefined,
    author: {
      '@type': 'Person',
      name: author,
      url: siteConfig.author.url,
    },
    datePublished: publishedTime,
    dateModified: modifiedTime || publishedTime,
    image: image || undefined,
    url: url,
    publisher: {
      '@type': 'Organization',
      name: siteConfig.name,
      url: siteConfig.url,
      logo: {
        '@type': 'ImageObject',
        // favicon.ico 는 구글이 요구하는 로고 비율·형식을 못 맞춘다. PNG 를 내는 경로를 쓴다.
        url: `${siteConfig.url}/apple-icon`,
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
  };
}

// 웹사이트 JSON-LD 구조화 데이터 생성
export function generateWebsiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteConfig.name,
    alternateName: siteConfig.alternateName,
    description: siteConfig.description,
    url: siteConfig.url,
    inLanguage: siteConfig.language,
    author: {
      '@type': 'Person',
      name: siteConfig.author.name,
      url: siteConfig.author.url,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteConfig.url}/blog?search={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

// Person/Organization JSON-LD 구조화 데이터 생성
export function generatePersonJsonLd() {
  return {
    '@context': 'https://schema.org',
    ...personEntity,
  };
}

// Breadcrumb JSON-LD 구조화 데이터 생성
export function generateBreadcrumbJsonLd(
  items: { name: string; url: string }[],
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/**
 * 포트폴리오 기간 문자열에서 시작 연·월만 뽑아 ISO 8601 로 바꾼다.
 * 본문에는 "2025.09 - 운영 중 (LIVE)", "2026.11 - 웹 앱 운영 중" 처럼 사람이 읽는 표기를 쓰는데,
 * schema.org dateCreated 는 날짜 형식만 받으므로 "2025-09", "2026" 으로 줄인다.
 * 연도를 못 찾으면 undefined 를 돌려 필드 자체를 빼게 한다.
 */
function toIsoDateCreated(dateCreated?: string): string | undefined {
  if (!dateCreated) return undefined;

  const matched = dateCreated.match(/(\d{4})(?:\s*[.\-/]\s*(\d{1,2})(?!\d))?/);
  if (!matched) return undefined;

  const [, year, month] = matched;
  if (!month) return year;

  const monthNumber = Number(month);
  if (monthNumber < 1 || monthNumber > 12) return year;

  return `${year}-${String(monthNumber).padStart(2, '0')}`;
}

// 포트폴리오용 CreativeWork JSON-LD 구조화 데이터 생성
export function generatePortfolioJsonLd({
  title,
  description,
  image,
  url,
  dateCreated,
  skills,
}: {
  title: string;
  description: string;
  image?: string;
  url: string;
  dateCreated?: string;
  skills?: string[];
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: title,
    description: description,
    // 썸네일은 public/ 기준 상대 경로라 수집기가 그대로 못 받는다. 절대 URL 로 바꾼다.
    image: image?.startsWith('/')
      ? new URL(image, siteConfig.url).toString()
      : image,
    url: url,
    dateCreated: toIsoDateCreated(dateCreated),
    creator: {
      '@type': 'Person',
      name: siteConfig.author.name,
      url: siteConfig.author.url,
    },
    keywords: skills?.join(', '),
  };
}

// 프로필 페이지용 ProfilePage JSON-LD 구조화 데이터 생성
export function generateProfilePageJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    mainEntity: {
      ...personEntity,
      description: siteConfig.description,
    },
  };
}
