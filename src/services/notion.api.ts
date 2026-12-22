import {
  isMissingNotionPageError,
  isPublishedBlogPost,
} from '@/lib/blog-post-visibility';
import { isBuildPhase } from '@/lib/build-phase';
import { appConfig } from '@/lib/config';
import { notion } from '@/services/notion.client';
import { NotionPage } from '@/types/notion.type';
import {
  GetPageResponse,
  ListBlockChildrenResponse,
} from '@notionhq/client';
import { BlockObjectResponse } from '@notionhq/client/build/src/api-endpoints';
import { cache } from 'react';

const dataSourceId = appConfig.notion.blogDataSourceId;

/** Notion 쿼리 1회가 돌려주는 최대 건수(API 상한). */
const QUERY_PAGE_SIZE = 100;

/**
 * 커서 순회 안전 상한. 100건씩 50회면 5,000건이라 현재 글 수(100건대)에 여유가 크고,
 * 응답이 잘못돼 커서가 끝나지 않을 때 무한 루프만 막는다.
 */
const MAX_QUERY_PAGES = 50;

type DataSourceQueryParams = Parameters<typeof notion.dataSources.query>[0];
type DataSourceQueryResponse = Awaited<
  ReturnType<typeof notion.dataSources.query>
>;

/**
 * `has_more`·`next_cursor` 를 따라가며 모든 페이지를 모아 한 응답으로 합친다.
 * 1회 조회는 100건까지만 돌려주므로, 합치지 않으면 101번째 글부터 사라진다.
 */
const queryAllDataSourcePages = async (
  params: Omit<DataSourceQueryParams, 'start_cursor' | 'page_size'>,
): Promise<DataSourceQueryResponse> => {
  const results: DataSourceQueryResponse['results'] = [];
  let response: DataSourceQueryResponse;
  let cursor: string | undefined = undefined;
  let fetched = 0;

  do {
    response = await notion.dataSources.query({
      ...params,
      page_size: QUERY_PAGE_SIZE,
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    results.push(...response.results);
    fetched++;

    cursor = response.has_more
      ? (response.next_cursor ?? undefined)
      : undefined;

    if (cursor && fetched >= MAX_QUERY_PAGES) {
      console.warn(
        `[notion] 커서 순회가 상한(${MAX_QUERY_PAGES}페이지)에 걸려 ${results.length}건에서 멈췄습니다.`,
      );
      cursor = undefined;
    }
  } while (cursor);

  return { ...response, results, has_more: false, next_cursor: null };
};

/** 발행 글 필터. 목록 조회 지점마다 같은 조건을 쓴다. */
const publishedFilter = {
  property: '발행',
  checkbox: { equals: true },
} as const;

// 자식 블록을 포함한 확장된 블록 타입
export type BlockWithChildren = BlockObjectResponse & {
  children?: BlockWithChildren[];
};

/** 발행 글 원응답. 모든 페이지를 합쳐 `results` 에 담고 `has_more` 는 false 로 닫는다. */
export const getPublishedPosts = async () => {
  return queryAllDataSourcePages({
    data_source_id: dataSourceId,
    filter: publishedFilter,
  });
};

/**
 * 발행 글 목록. 같은 렌더 안에서는 한 번만 조회한다(cache).
 * 빌드 중 조회 실패는 그대로 던진다. 빈 배열로 넘기면 글이 빠진 채 배포된다.
 */
export const getBlogPosts = cache(async (): Promise<NotionPage[]> => {
  if (!dataSourceId) {
    throw new Error('NOTION_DATA_SOURCE_ID가 설정되지 않았습니다.');
  }

  try {
    const response = await queryAllDataSourcePages({
      data_source_id: dataSourceId,
      filter: publishedFilter,
      sorts: [
        {
          property: '날짜',
          direction: 'descending',
        },
      ],
    });
    // 3. 타입 단언
    return response.results as NotionPage[];
  } catch (error) {
    if (isBuildPhase()) throw error;
    console.error('Notion API Error:', error);
    return []; // 오류 발생 시 빈 배열 반환
  }
});

/**
 * 목록·카드용 본문 요약. DB에 요약 property가 없어 본문 앞쪽 paragraph의
 * 텍스트를 이어붙여 만든다. 홈처럼 서버에서 소수의 글에만 사용할 것
 * (글마다 블록 조회 1회가 추가되므로 전체 목록에는 부적합).
 */
export const getPostExcerpt = async (
  pageId: string,
  maxLength = 150,
): Promise<string> => {
  try {
    const response = await notion.blocks.children.list({
      block_id: pageId,
      page_size: 12,
    });
    const blocks = response.results.filter(
      (block): block is BlockObjectResponse => 'type' in block,
    );
    const collect = (types: string[]) =>
      blocks
        .map((block) => {
          if (!types.includes(block.type)) return '';
          const value = (block as unknown as Record<string, unknown>)[
            block.type
          ] as { rich_text?: { plain_text: string }[] };
          return value?.rich_text?.map((rt) => rt.plain_text).join('') ?? '';
        })
        .filter(Boolean)
        .join(' ');

    // 문단 우선, 문단이 없는 글(목록·소제목으로 시작)은 목록/제목 텍스트로 폴백
    const text =
      collect(['paragraph']) ||
      collect([
        'bulleted_list_item',
        'numbered_list_item',
        'heading_2',
        'heading_3',
        'quote',
        'callout',
      ]);
    if (text.length <= maxLength) return text;
    return `${text.slice(0, maxLength).trimEnd()}…`;
  } catch (error) {
    console.error('Notion excerpt fetch error:', error);
    return '';
  }
};

/** 페이지 메타. generateMetadata 와 페이지 본문이 같은 렌더에서 두 번 부르므로 cache 로 1회만 조회한다. */
export const getPost = cache(async (id: string): Promise<GetPageResponse> => {
  const response = await notion.pages.retrieve({ page_id: id });
  return response;
});

/**
 * ID 로 공개 블로그 글을 조회한다. 발행되지 않았거나(`발행` 체크 해제·휴지통) 없는 ID 면 null.
 * 블로그 글을 ID 로 여는 경로(상세·OG 이미지·커버 프록시)는 getPost 대신 이것을 쓴다.
 * 한도 초과·5xx 같은 일시 오류는 그대로 던진다(판별 기준은 `@/lib/blog-post-visibility`).
 */
export const getPublishedPost = cache(
  async (id: string): Promise<NotionPage | null> => {
    let page: GetPageResponse;
    try {
      page = await getPost(id);
    } catch (error) {
      if (isMissingNotionPageError(error)) return null;
      throw error;
    }
    return isPublishedBlogPost(page) ? page : null;
  },
);

/** 단일 블록을 ID로 직접 조회 (중첩·페이지네이션과 무관하게 안전). */
export const getBlock = async (blockId: string) => {
  return notion.blocks.retrieve({ block_id: blockId });
};

export const getPostContent = async (
  id: string,
): Promise<ListBlockChildrenResponse> => {
  const response = await notion.blocks.children.list({ block_id: id });
  return response;
};

/**
 * 특정 블록의 자식 블록들을 가져옵니다.
 */
export const getBlockChildren = async (
  blockId: string,
): Promise<BlockObjectResponse[]> => {
  const blocks: BlockObjectResponse[] = [];
  let cursor: string | undefined = undefined;

  do {
    const response = await notion.blocks.children.list({
      block_id: blockId,
      start_cursor: cursor,
    });

    blocks.push(
      ...response.results.filter(
        (block): block is BlockObjectResponse => 'type' in block,
      ),
    );

    cursor = response.has_more
      ? (response.next_cursor ?? undefined)
      : undefined;
  } while (cursor);

  return blocks;
};

export const getBlocksWithChildren = async (
  blockId: string,
): Promise<BlockWithChildren[]> => {
  const blocks = await getBlockChildren(blockId);

  const blocksWithChildren = await Promise.all(
    blocks.map(async (block): Promise<BlockWithChildren> => {
      if (block.has_children) {
        const children = await getBlocksWithChildren(block.id);
        return { ...block, children };
      }
      return block;
    }),
  );

  return blocksWithChildren;
};

export const getPostContentWithChildren = async (
  pageId: string,
): Promise<BlockWithChildren[]> => {
  return getBlocksWithChildren(pageId);
};

export async function getPostsByCategory(category: string) {
  if (!dataSourceId) {
    throw new Error('NOTION_DATA_SOURCE_ID가 설정되지 않았습니다.');
  }

  try {
    const response = await queryAllDataSourcePages({
      data_source_id: dataSourceId,
      filter: {
        and: [
          publishedFilter,
          {
            property: '카테고리',
            select: {
              equals: category,
            },
          },
        ],
      },
      sorts: [
        {
          property: '날짜',
          direction: 'descending',
        },
      ],
    });
    return response.results as NotionPage[];
  } catch (error) {
    console.error('Notion API Error:', error);
    return [];
  }
}
