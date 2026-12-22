import { isBuildPhase } from '@/lib/build-phase';
import { siteConfig } from '@/lib/seo';
import { getBlogPosts } from '@/services/notion.api';
import { getNotionBlogTitle } from '@/utils/getResource';
import type { NotionPage } from '@/types/notion.type';

export const revalidate = 3600;

/** XML 특수문자 이스케이프 */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toItemXml(post: NotionPage): string {
  const title = getNotionBlogTitle(post);
  const category = post.properties.카테고리?.select?.name;
  const url = `${siteConfig.url}/blog/${post.id}`;
  const dateStr =
    post.properties.날짜?.date?.start ?? post.properties.생성일.created_time;
  const pubDate = new Date(dateStr).toUTCString();
  // 사이트 설명을 항목마다 되풀이하면 리더에서 전부 같은 글로 보인다.
  // 분류는 category 요소가 따로 나르므로 설명에는 글 제목만 싣는다.
  const description = title;

  return [
    '    <item>',
    `      <title>${escapeXml(title)}</title>`,
    `      <link>${escapeXml(url)}</link>`,
    `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
    `      <pubDate>${pubDate}</pubDate>`,
    ...(category ? [`      <category>${escapeXml(category)}</category>`] : []),
    `      <description>${escapeXml(description)}</description>`,
    '    </item>',
  ].join('\n');
}

/** RSS 2.0 피드. 운영 중 Notion fetch 실패 시에도 빈 channel의 유효한 XML을 반환하고, 빌드에서는 실패로 끝낸다. */
export async function GET() {
  let itemsXml = '';
  try {
    const posts = await getBlogPosts();
    itemsXml = posts.map(toItemXml).join('\n');
  } catch (error) {
    if (isBuildPhase()) throw error;
    itemsXml = '';
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(siteConfig.name)}</title>`,
    `    <link>${escapeXml(siteConfig.url)}</link>`,
    `    <description>${escapeXml(siteConfig.description)}</description>`,
    `    <language>${siteConfig.language}</language>`,
    `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(`${siteConfig.url}/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    itemsXml,
    '  </channel>',
    '</rss>',
  ]
    .filter(Boolean)
    .join('\n');

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
