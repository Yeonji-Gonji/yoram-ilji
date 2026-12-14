'use client';

import dayjs from 'dayjs';
import Link from 'next/link';
import RetryImage from './RetryImage';
import ViewCount from './ViewCount';

/**
 * 목록 카드가 쓰는 최소 필드.
 * 글 131건의 raw NotionPage 를 통째로 클라이언트까지 내리면 RSC 페이로드가 커지므로,
 * 서버에서 이 모양으로 줄여 넘깁니다.
 */
export interface BlogCardItem {
  id: string;
  title: string;
  /** 분류가 없는 글은 null */
  category: string | null;
  /** 표시 날짜: '날짜'(실제 발행일) 우선, 없으면 생성일 */
  date: string;
  /** S3 임시 URL 은 프록시 경로로 바뀐 뒤의 값. 커버가 없으면 null */
  coverImageUrl: string | null;
}

export default function BlogCard({
  item,
  views,
  /** 화면 밖 카드는 지연 로딩으로 둡니다. 첫 화면 카드만 eager 로 올립니다. */
  priority = false,
}: {
  item: BlogCardItem;
  views?: number | null;
  priority?: boolean;
}) {
  const { id, title, category, date, coverImageUrl } = item;
  const createdDate = dayjs(date).format('YYYY.MM.DD');

  return (
    <Link href={`/blog/${id}`} className="group block select-none">
      <article className="flex flex-col h-full overflow-hidden transition-shadow duration-300">
        {/* 이미지 영역 */}
        <div className="relative aspect-4/3 overflow-hidden bg-linear-to-br from-gray-100 rounded-2xl to-gray-200 dark:from-gray-800 dark:to-gray-700">
          {coverImageUrl ? (
            <RetryImage
              src={coverImageUrl}
              alt={title}
              fill
              draggable={false}
              loading={priority ? 'eager' : 'lazy'}
              className="object-cover transition-transform duration-500 group-hover:scale-110 pointer-events-none"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              fallback={
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-4xl">📝</span>
                </div>
              }
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-4xl">📝</span>
            </div>
          )}

          {/* 카테고리 태그 */}
          {category && (
            <div className="absolute top-3 left-3">
              <span
                className="px-3 py-1 text-xs font-medium bg-white/90 dark:bg-black/70
                             text-gray-800 dark:text-gray-200 rounded-full backdrop-blur-sm">
                {category}
              </span>
            </div>
          )}

          <div className="absolute bottom-0 left-0 flex flex-col text-start flex-1 p-4 z-10 bg-white/65 backdrop-blur-xs w-full">
            <h3
              className="font-semibold line-clamp-2 leading-tight mb-2 text-dark-900!
                        group-hover:text-point transition-all duration-300">
              {title}
            </h3>
            <div className="flex items-center justify-between text-sm gap-2">
              <p className="text-dark-400! mt-auto">{createdDate}</p>
              <ViewCount count={views} />
            </div>
          </div>
        </div>
      </article>
    </Link>
  );
}
