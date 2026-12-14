import { isMissingNotionPageError } from '@/lib/blog-post-visibility';
import { getBlock, getPublishedPost } from '@/services/notion.api';
import { BlockObjectResponse } from '@notionhq/client';
import { NextRequest, NextResponse } from 'next/server';

/** 하이픈이 든 36자 UUID 와 하이픈을 뺀 32자 hex 를 모두 Notion ID 로 본다. */
const NOTION_ID_PATTERN =
  /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * 프록시로 내보낼 업스트림 MIME 목록.
 * `image/svg+xml` 은 스크립트를 품을 수 있고 `text/html` 은 같은 출처에서 그대로 실행되므로 뺀다.
 */
const ALLOWED_IMAGE_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

/** 업스트림 본문 상한 10MB, 응답 대기 상한 10초. */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 10_000;

const isNotionId = (value: string | null): value is string =>
  value !== null && NOTION_ID_PATTERN.test(value);

/** 하이픈 유무와 대소문자가 달라도 같은 ID 로 비교하기 위한 정규화. */
const normalizeNotionId = (value: string): string =>
  value.replace(/-/g, '').toLowerCase();

const notFound = () =>
  NextResponse.json({ error: 'Image not found' }, { status: 404 });

/** 발행된 글의 커버 이미지 주소. 미발행·없는 글이면 null. */
async function resolveCoverUrl(pageId: string): Promise<string | null> {
  const post = await getPublishedPost(pageId);
  const cover = post?.cover;

  if (cover?.type === 'file') return cover.file.url;
  if (cover?.type === 'external') return cover.external.url;
  return null;
}

/**
 * 본문 이미지 블록의 주소. 블록 ID 만으로는 공개 여부를 알 수 없으므로
 * 글의 발행 여부를 먼저 보고, 블록이 정말 그 글의 것인지 부모로 확인한다.
 */
async function resolveBlockImageUrl(
  pageId: string,
  blockId: string,
): Promise<string | null> {
  // 미발행 글의 블록은 ID 를 알아도 열어주지 않는다.
  const post = await getPublishedPost(pageId);
  if (!post) return null;

  let block: BlockObjectResponse;
  try {
    block = (await getBlock(blockId)) as BlockObjectResponse;
  } catch (error) {
    // 없는 블록·형식이 틀린 ID 는 장애가 아니라 404 다.
    if (isMissingNotionPageError(error)) return null;
    throw error;
  }

  if (!block || !('type' in block)) return null;
  if (block.archived === true || block.in_trash === true) return null;

  // 최상위 블록은 부모가 글 자체다. 다른 글(특히 미발행 글)의 블록이면 내주지 않는다.
  // 중첩 블록의 부모는 `block_id` 라 여기서 가릴 수 없고, 상세 화면이 같은 글의 블록만 요청한다.
  if (
    block.parent?.type === 'page_id' &&
    normalizeNotionId(block.parent.page_id) !== normalizeNotionId(pageId)
  ) {
    return null;
  }

  if (block.type !== 'image') return null;
  const image = block.image;
  if (image.type === 'file') return image.file.url;
  if (image.type === 'external') return image.external.url;
  return null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const pageId = searchParams.get('pageId');
  const blockId = searchParams.get('blockId');
  const type = searchParams.get('type') || 'cover';

  try {
    let imageUrl: string | null = null;

    if (type === 'cover') {
      // 블로그 글 커버 이미지. 상세 페이지와 같은 기준으로 미발행·없는 글은 404 로 떨어진다.
      // ID 형식부터 보고 거르면 잘못된 값으로 Notion 을 호출하지 않는다.
      if (!isNotionId(pageId)) return notFound();
      imageUrl = await resolveCoverUrl(pageId);
    } else if (type === 'block') {
      // 본문 내 이미지 블록: 글 ID 와 블록 ID 를 함께 받아 ID 로 직접 조회한다.
      if (!isNotionId(pageId) || !isNotionId(blockId)) return notFound();
      imageUrl = await resolveBlockImageUrl(pageId, blockId);
    }

    if (!imageUrl) return notFound();

    // Notion 이 돌려준 주소라도 그대로 믿지 않는다. http·file 같은 다른 스킴은 거절한다.
    let upstream: URL;
    try {
      upstream = new URL(imageUrl);
    } catch {
      return NextResponse.json({ error: 'Invalid image URL' }, { status: 400 });
    }
    if (upstream.protocol !== 'https:') {
      return NextResponse.json({ error: 'Invalid image URL' }, { status: 400 });
    }

    // 이미지를 가져와서 프록시
    const imageResponse = await fetch(imageUrl, {
      next: { revalidate: 0 }, // 항상 신선한 데이터 가져오기
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!imageResponse.ok) {
      return NextResponse.json(
        { error: 'Failed to fetch image' },
        { status: imageResponse.status },
      );
    }

    // `image/png; charset=binary` 처럼 파라미터가 붙어 오는 경우가 있어 앞부분만 본다.
    const contentType = (imageResponse.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();

    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      return NextResponse.json(
        { error: 'Unsupported image type' },
        { status: 415 },
      );
    }

    // 본문을 읽기 전에 선언된 길이로 한 번 거르고, 읽은 뒤 실제 크기로 다시 본다.
    const declaredLength = Number(imageResponse.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'Image too large' }, { status: 413 });
    }

    const imageBuffer = await imageResponse.arrayBuffer();
    if (imageBuffer.byteLength > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: 'Image too large' }, { status: 413 });
    }

    return new NextResponse(imageBuffer, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
        // 브라우저가 본문을 보고 타입을 다시 추측하지 않게 한다.
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Notion image proxy error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
