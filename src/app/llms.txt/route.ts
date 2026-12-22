import { isBuildPhase } from '@/lib/build-phase';
import { siteConfig } from '@/lib/seo';
import { getBlogPosts } from '@/services/notion.api';
import { getPortfolioCards } from '@/services/portfolio.api';
import { getNotionBlogTitle } from '@/utils/getResource';
import type { NotionPage } from '@/types/notion.type';

export const revalidate = 3600;

/** 목록에 적을 작성일(YYYY-MM-DD). 발행일(날짜)이 없으면 생성일을 쓴다. */
function getPostDate(post: NotionPage): string | null {
  const source =
    post.properties.날짜?.date?.start ??
    post.properties.생성일?.created_time ??
    post.created_time;
  if (!source) return null;

  const date = new Date(source);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/**
 * llms.txt: LLM 크롤러용 사이트 안내 문서 (https://llmstxt.org 표준 형식).
 * 운영 중 Notion fetch 실패 시에도 정적 부분은 항상 반환하고, 빌드에서는 실패로 끝낸다.
 */
export async function GET() {
  const lines: string[] = [
    `# ${siteConfig.name}`,
    '',
    `> ${siteConfig.description}`,
    '',
    `${siteConfig.name}(${siteConfig.url})는 프론트엔드 개발자 김준희(${siteConfig.author.name})의 개인 사이트입니다. 김준희는 주식회사 업폴의 프로덕트 엔지니어로, React, Next.js, TypeScript 기반 웹 프론트엔드와 임베드형 AI 에이전트 SDK, 생성형 엔진 최적화(GEO)와 답변 엔진 최적화(AEO)를 주로 다룹니다.`,
    '',
    `이 사이트에는 위 주제를 다룬 기술 블로그 글과 웹 개발·디자인 포트폴리오 프로젝트가 실려 있습니다. GitHub 은 ${siteConfig.author.url} 입니다.`,
    '',
  ];

  // 블로그 섹션
  try {
    const posts = await getBlogPosts();
    if (posts.length > 0) {
      lines.push('## 블로그', '');
      for (const post of posts) {
        const title = getNotionBlogTitle(post);
        const category = post.properties.카테고리?.select?.name;
        const meta = [getPostDate(post), category].filter(Boolean).join(' · ');
        const desc = meta || '기술 블로그 글';
        lines.push(`- [${title}](${siteConfig.url}/blog/${post.id}): ${desc}`);
      }
      lines.push('');
    }
  } catch (error) {
    if (isBuildPhase()) throw error;
    // Notion fetch 실패 시 블로그 섹션 생략
  }

  // 포트폴리오 섹션
  try {
    const cards = await getPortfolioCards();
    if (cards.length > 0) {
      lines.push('## 포트폴리오', '');
      for (const card of cards) {
        const desc = card.description || card.subtitle || '포트폴리오 프로젝트';
        lines.push(
          `- [${card.title}](${siteConfig.url}/portfolio/${card.id}): ${desc}`,
        );
      }
      lines.push('');
    }
  } catch {
    // Notion fetch 실패 시 포트폴리오 섹션 생략
  }

  // 주요 페이지 섹션 (정적)
  lines.push(
    '## 주요 페이지',
    '',
    `- [홈](${siteConfig.url}): 소개와 대표 작업 모음`,
    `- [블로그](${siteConfig.url}/blog): 기술 블로그 글 목록`,
    `- [포트폴리오](${siteConfig.url}/portfolio): 프로젝트 포트폴리오 목록`,
    `- [프로필](${siteConfig.url}/profile): 개발자 프로필과 경력 소개`,
    '',
  );

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
