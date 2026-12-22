import NotionBlock from '@/components/common/NotionBlock';
import ViewCount from '@/components/common/ViewCount';
import { getViewsForPath } from '@/lib/analytics';
import {
  generateArticleJsonLd,
  generateBreadcrumbJsonLd,
  generateSeoMetadata,
  safeJsonLd,
  siteConfig,
} from '@/lib/seo';
import {
  getBlogPosts,
  getPostContentWithChildren,
  getPostExcerpt,
  getPublishedPost,
  type BlockWithChildren,
} from '@/services/notion.api';
import { NotionPage } from '@/types/notion.type';
import { getNotionBlogImageUrl, getNotionBlogTitle } from '@/utils/getResource';
import {
  getProxiedCoverUrl,
  getShareableCoverUrl,
} from '@/utils/notion-image-url';
import dayjs from 'dayjs';
import { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';

// dynamicParams 는 기본값(true)을 유지한다: 새로 발행한 글이 재배포 없이 요청 시점에 렌더되어야 한다.
// 그래서 목록에 없는 ID 도 여기까지 오므로, 발행 여부는 getPublishedPost 로 매 렌더 다시 판별한다.
/**
 * 빌드에서 미리 만들 최근 글 수. 나머지는 첫 요청 때 만들어 ISR 로 캐시한다.
 * 글이 늘어도 빌드의 Notion 호출 수와 시간이 함께 늘지 않게 하려는 값이다.
 */
const PRERENDERED_POST_COUNT = 30;

export async function generateStaticParams() {
  const posts = await getBlogPosts();

  return posts.slice(0, PRERENDERED_POST_COUNT).map((post) => ({
    id: post.id,
  }));
}

export const revalidate = 60;

type Props = {
  params: Promise<{ id: string }>;
};

/** 글의 실제 작성일. '날짜'(직접 적는 발행일)가 있으면 그 값, 없으면 Notion 생성 시각. */
function getPublishedTime(post: NotionPage): string {
  return (
    post.properties.날짜?.date?.start ?? post.properties.생성일.created_time
  );
}

/**
 * 글의 마지막 수정 시각. 페이지의 last_edited_time 이 1순위이고,
 * DB 에 '발행일'(last_edited_time 속성)을 둔 글은 그 값, 둘 다 없으면 작성일로 둔다.
 * '발행일'은 공통 스키마에 없는 선택 속성이라 좁힌 타입으로만 읽는다.
 */
function getModifiedTime(post: NotionPage, publishedTime: string): string {
  const editedProperty = (
    post.properties as { 발행일?: { last_edited_time?: string } }
  ).발행일;

  return (
    post.last_edited_time ?? editedProperty?.last_edited_time ?? publishedTime
  );
}

/**
 * 이미 받아 둔 본문 블록에서 앞쪽 문단 글을 이어붙여 요약을 만든다.
 * 조회를 더 하지 않으려고 getPostExcerpt 대신 쓰는 순수 함수다.
 */
function getExcerptFromBlocks(
  blocks: BlockWithChildren[],
  maxLength = 150,
): string {
  const text = blocks
    .filter((block) => block.type === 'paragraph')
    .map((block) => {
      const value = (block as unknown as Record<string, unknown>).paragraph as
        | { rich_text?: { plain_text: string }[] }
        | undefined;
      return value?.rich_text?.map((item) => item.plain_text).join('') ?? '';
    })
    .filter(Boolean)
    .join(' ')
    .trim();

  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trimEnd()}…`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const post = await getPublishedPost(id);
  if (!post) notFound();
  const title = getNotionBlogTitle(post);
  // og:image·twitter:image 는 수집기가 나중에 따로 받아 가므로 만료되는 S3 임시 URL 을 쓰지 않는다.
  const coverImage = getShareableCoverUrl(
    getNotionBlogImageUrl(post),
    id,
    siteConfig.url,
  );
  const category = post.properties.카테고리.select?.name;
  const publishedTime = getPublishedTime(post);
  const modifiedTime = getModifiedTime(post, publishedTime);
  // 요약은 본문 앞쪽 문단에서 만든다. 본문이 비었거나 조회에 실패하면 제목으로 돌아간다.
  const excerpt = await getPostExcerpt(id);
  const description = excerpt || `${category ? `[${category}] ` : ''}${title}`;

  return {
    ...generateSeoMetadata({
      title,
      description,
      image: coverImage,
      pathname: `/blog/${id}`,
    }),
    keywords: [category, '기술 블로그', '프론트엔드', title].filter(
      (k): k is string => Boolean(k),
    ),
    openGraph: {
      title: `${title} | ${siteConfig.name}`,
      description,
      // 아래 openGraph 가 generateSeoMetadata 의 값을 통째로 덮으므로
      // url·siteName·locale 을 여기서 다시 적어 빠지지 않게 한다.
      url: `${siteConfig.url}/blog/${id}`,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
      type: 'article',
      publishedTime,
      modifiedTime,
      authors: [siteConfig.author.name],
      images: coverImage
        ? [
            {
              url: coverImage,
              width: 1200,
              height: 630,
              alt: title,
            },
          ]
        : undefined,
    },
  };
}

export default async function PostPage({ params }: Props) {
  const { id } = await params;
  const post = await getPublishedPost(id);
  if (!post) notFound();
  const blocks = await getPostContentWithChildren(id);
  const views = await getViewsForPath(`/blog/${id}`);
  const category = post.properties.카테고리.select?.name;
  const title = getNotionBlogTitle(post);
  const originalCoverImage = getNotionBlogImageUrl(post);
  const coverImage = getProxiedCoverUrl(originalCoverImage, id);
  const publishedTime = getPublishedTime(post);
  const modifiedTime = getModifiedTime(post, publishedTime);

  // 요약은 이미 받아 둔 블록에서 뽑는다(조회 추가 없음). 본문이 비면 제목으로 돌아간다.
  const description =
    getExcerptFromBlocks(blocks) ||
    `${category ? `[${category}] ` : ''}${title}`;

  const jsonLd = generateArticleJsonLd({
    title,
    description,
    publishedTime,
    modifiedTime,
    author: siteConfig.author.name,
    image: getShareableCoverUrl(originalCoverImage, id, siteConfig.url),
    url: `${siteConfig.url}/blog/${id}`,
    category,
  });

  const breadcrumbJsonLd = generateBreadcrumbJsonLd([
    { name: '홈', url: siteConfig.url },
    { name: '블로그', url: `${siteConfig.url}/blog` },
    { name: title, url: `${siteConfig.url}/blog/${id}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd) }}
      />
      <div className="relative h-[calc(50vh)] overflow-hidden">
        {/* <div className="absolute inset-0 bg-linear-to-br from-[#833AB4] via-[#FD1D1D] to-transparent opacity-50" /> */}
        {coverImage && (
          <Image
            src={coverImage}
            alt={title}
            width={1920}
            height={1080}
            className="h-full w-full object-cover"
            unoptimized
            priority
          />
        )}
      </div>
      <div className="w-full h-full dark:bg-dark-800">
        <div className="max-w-4xl mx-auto py-20 px-4 ">
          <div className="flex flex-col gap-2">
            {category && (
              <span className="w-fit text-xs font-medium rounded-full backdrop-blur-sm px-2 py-1 border-point border text-point">
                {category}
              </span>
            )}
            <h1 className="text-4xl font-medium mb-4">{title}</h1>
          </div>
          <div className="flex items-center mb-8 gap-4 text-dark-400">
            <span>
              작성일: {dayjs(publishedTime).format('YYYY년 MM월 DD일')}
            </span>
            <ViewCount count={views} />
          </div>
          <article className="text-dark-900 dark:text-light-300">
            {blocks.map((block) => (
              <NotionBlock key={block.id} block={block} pageId={id} />
            ))}
          </article>
        </div>
      </div>
    </>
  );
}
