'use client';

import clsx from 'clsx';
import { motion } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import BlogCard, { type BlogCardItem } from '../common/BlogCard';

interface Props {
  posts: BlogCardItem[];
  /** 경로별 누적 조회수 맵 (GA4). 미설정/실패 시 null. */
  viewsMap?: Record<string, number> | null;
}

/**
 * 등장 애니메이션을 붙일 카드 수.
 * 뒤쪽 카드까지 지연 애니메이션을 걸면 131건에서 첫 렌더가 느려지므로 첫 화면만 움직입니다.
 */
const ANIMATED_COUNT = 9;

/**
 * 주소의 `?search=` 를 읽어 검색어 상태에 맞춥니다.
 *
 * useSearchParams 는 정적 렌더를 가장 가까운 Suspense 경계까지 클라이언트 렌더로 돌립니다.
 * 그래서 목록 바깥의 이 작은 컴포넌트에만 두어, 카드의 `<Link>` 가 초기 HTML 에 남게 합니다.
 */
function SearchParamsSync({
  onChange,
}: {
  onChange: (value: string) => void;
}) {
  const searchParams = useSearchParams();
  const search = searchParams.get('search') ?? '';

  useEffect(() => {
    onChange(search);
  }, [search, onChange]);

  return null;
}

export default function BlogListClient({ posts, viewsMap }: Props) {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // 고유 카테고리 추출
  const categories = useMemo(() => {
    const categorySet = new Set<string>();
    posts.forEach((post) => {
      if (post.category) categorySet.add(post.category);
    });
    return Array.from(categorySet).sort();
  }, [posts]);

  // 카테고리와 검색어로 거른 글. 검색어는 제목과 카테고리에서 찾습니다.
  const filteredPosts = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return posts.filter((post) => {
      if (selectedCategory && post.category !== selectedCategory) return false;
      if (!keyword) return true;
      return (
        post.title.toLowerCase().includes(keyword) ||
        Boolean(post.category?.toLowerCase().includes(keyword))
      );
    });
  }, [posts, selectedCategory, search]);

  // 검색어를 주소에 남겨 WebSite JSON-LD 의 SearchAction 과 같은 주소로 공유되게 합니다.
  const handleSearchChange = (value: string) => {
    setSearch(value);
    const keyword = value.trim();
    router.replace(
      keyword ? `/blog?search=${encodeURIComponent(keyword)}` : '/blog',
      { scroll: false },
    );
  };

  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <SearchParamsSync onChange={setSearch} />
      </Suspense>

      {/* 검색 */}
      <form role="search" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="blog-search" className="sr-only">
          글 검색
        </label>
        <input
          id="blog-search"
          type="search"
          name="search"
          value={search}
          onChange={(event) => handleSearchChange(event.target.value)}
          placeholder="제목이나 카테고리로 검색"
          autoComplete="off"
          className="w-full rounded-full border border-dark-400/30 bg-transparent px-5 py-3 text-sm outline-none transition-colors focus:border-point"
        />
      </form>

      {/* 카테고리 필터 */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedCategory(null)}
          className={clsx(
            'px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 cursor-pointer',
            {
              'bg-point text-white': selectedCategory === null,
              'bg-light-400 dark:bg-dark-600 text-dark-600 dark:text-light-300 hover:bg-point-light dark:hover:bg-point-dark':
                selectedCategory !== null,
            },
          )}>
          전체
        </button>
        {categories.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => setSelectedCategory(category)}
            className={clsx(
              'px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 cursor-pointer',
              {
                'bg-point text-white': selectedCategory === category,
                'bg-light-300 dark:bg-dark-700 text-dark-600 dark:text-light-300 hover:bg-point-light dark:hover:bg-point-dark':
                  selectedCategory !== category,
              },
            )}>
            {category}
          </button>
        ))}
      </div>

      {/* 필터 결과 카운트 */}
      <p className="text-sm text-dark-600 pb-6 border-b border-dark-400/30">
        {filteredPosts.length}개의 포스트
      </p>

      {/*
        거른 글을 전부 그립니다. 예전처럼 9건만 그리고 나머지를 스크롤 뒤로 미루면
        수집기가 초기 HTML 에서 나머지 글의 링크를 못 봅니다.
        이미지는 next/image 의 기본 지연 로딩으로 두어 첫 화면 비용을 억제합니다.
      */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredPosts.map((post, index) =>
          index < ANIMATED_COUNT ? (
            <motion.div
              key={post.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: index * 0.05 }}>
              <BlogCard
                item={post}
                views={viewsMap ? (viewsMap[`/blog/${post.id}`] ?? 0) : null}
                priority={index < 3}
              />
            </motion.div>
          ) : (
            <div key={post.id}>
              <BlogCard
                item={post}
                views={viewsMap ? (viewsMap[`/blog/${post.id}`] ?? 0) : null}
              />
            </div>
          ),
        )}
      </div>

      {/* 포스트 없음 메시지 */}
      {filteredPosts.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <span className="text-4xl mb-4">📭</span>
          <p className="text-dark-300 dark:text-dark-500">
            {search.trim()
              ? '검색 결과가 없습니다.'
              : '해당 카테고리에 포스트가 없습니다.'}
          </p>
        </div>
      )}
    </div>
  );
}
