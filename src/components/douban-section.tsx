'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client-api';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { DoubanItem } from '@/lib/types';
import {
  MOVIE_TAGS,
  TV_TAGS,
  normalizeDoubanCategories,
  type DoubanCategory,
} from '@/lib/douban-categories';
import { mergeRecommendationPages, nextRecommendationOffset, RECOMMEND_PAGE_SIZE } from '@/lib/recommendation-pages';
import { DoubanCard } from './video-card';

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

const FILTER_GENRES = ['剧情', '喜剧', '动作', '爱情', '科幻', '动画', '悬疑', '惊悚', '犯罪', '古装', '武侠', '奇幻'];
const FILTER_COUNTRIES = ['中国大陆', '中国香港', '中国台湾', '美国', '日本', '韩国', '英国', '法国', '泰国', '新加坡'];
const FILTER_YEARS = [
  { label: '2026', value: '2026,2026' },
  { label: '2025', value: '2025,2025' },
  { label: '2024', value: '2024,2024' },
  { label: '2023', value: '2023,2023' },
  { label: '2020-2022', value: '2020,2022' },
  { label: '2010年代', value: '2010,2019' },
  { label: '2000年代', value: '2000,2009' },
  { label: '更早', value: '1900,1999' },
];
const FILTER_SORTS = [
  { label: '排序（近期热度）', value: 'U' },
  { label: '评分最高', value: 'S' },
  { label: '最新上映', value: 'R' },
];

export function RecommendSection({ onPick }: { onPick: (title: string) => void }) {
  const doubanEnabled = useAppStore((s) => s.doubanEnabled);
  const recommendSource = useAppStore((s) => s.recommendSource);

  if (!doubanEnabled) return null;
  if (recommendSource === 'bangumi') return <BangumiView onPick={onPick} />;
  if (recommendSource === 'hot-list') return <HotListView onPick={onPick} />;
  if (recommendSource === 'tmdb') return <TmdbView onPick={onPick} />;
  return <DoubanView onPick={onPick} />;
}

function DoubanView({ onPick }: { onPick: (title: string) => void }) {
  const rawCategories = useAppStore((s) => s.doubanCategories);
  const categories = useMemo(() => normalizeDoubanCategories(rawCategories), [rawCategories]);
  const custom = categories.length > 0;
  const first = categories[0];

  const [activeId, setActiveId] = useState<string | null>(first?.id ?? null);
  const [type, setType] = useState<'movie' | 'tv'>(first?.type ?? 'movie');
  const [tag, setTag] = useState(first?.tag ?? '热门');

  const [genre, setGenre] = useState('');
  const [country, setCountry] = useState('');
  const [yearRange, setYearRange] = useState('');
  const [sort, setSort] = useState('U');

  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!custom) {
      if (activeId !== null) setActiveId(null);
      return;
    }
    if (!categories.some((c) => c.id === activeId)) {
      const next = categories[0];
      setActiveId(next.id);
      setType(next.type);
      setTag(next.tag);
    }
  }, [custom, categories, activeId]);

  const hasAdvancedFilter = Boolean(genre || country || yearRange || sort !== 'U');

  const query = useInfiniteQuery({
    queryKey: ['douban-scroll', type, tag, genre, country, yearRange, sort, RECOMMEND_PAGE_SIZE],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      if (!hasAdvancedFilter) {
        return api.douban(type, tag, pageParam, RECOMMEND_PAGE_SIZE, signal);
      }
      const params = new URLSearchParams({
        type,
        tag,
        pageStart: String(pageParam),
        pageSize: String(RECOMMEND_PAGE_SIZE),
        genres: genre,
        countries: country,
        year_range: yearRange,
        sort,
      });
      const res = await fetch(`/api/douban?${params.toString()}`, { signal });
      if (!res.ok) throw new Error('请求豆瓣筛选接口失败');
      return res.json();
    },
    getNextPageParam: (last, pages, offset) => nextRecommendationOffset(last, pages, offset),
    retry: false,
  });

  const tags = type === 'movie' ? MOVIE_TAGS : TV_TAGS;
  const items = useMemo(() => mergeRecommendationPages(query.data?.pages ?? []), [query.data]);
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = query;

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasNextPage || isFetching || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void fetchNextPage({ cancelRefetch: false });
    }, { rootMargin: '600px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage, type, tag, genre, country, yearRange, sort]);

  const switchType = (t: 'movie' | 'tv') => {
    if (t === type) return;
    setType(t);
    setTag('热门');
  };

  const selectCategory = (c: DoubanCategory) => {
    if (c.id === activeId) return;
    setActiveId(c.id);
    setType(c.type);
    setTag(c.tag);
  };

  const resetFilters = () => {
    setGenre('');
    setCountry('');
    setYearRange('');
    setSort('U');
  };

  return (
    <section aria-label="影视推荐">
      <div className="flex flex-wrap items-center gap-4 mb-3">
        <span className="text-sm text-muted">分类</span>
        {!custom && (
          <div className="flex bg-chip rounded-full p-0.5">
            <button
              onClick={() => switchType('movie')}
              className={cn(
                'px-3.5 py-1 text-xs rounded-full transition-all',
                type === 'movie' ? 'bg-accent text-on-accent font-medium shadow-sm' : 'text-muted hover:text-content'
              )}
            >
              电影
            </button>
            <button
              onClick={() => switchType('tv')}
              className={cn(
                'px-3.5 py-1 text-xs rounded-full transition-all',
                type === 'tv' ? 'bg-accent text-on-accent font-medium shadow-sm' : 'text-muted hover:text-content'
              )}
            >
              剧集
            </button>
          </div>
        )}

        {!hasAdvancedFilter && (
          <div className="flex flex-wrap gap-1.5">
            {custom
              ? categories.map((c) => (
                <button
                  key={c.id}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-xs transition-colors',
                    c.id === activeId ? 'bg-accent text-on-accent' : 'bg-chip text-muted hover:text-content hover:bg-hover'
                  )}
                  onClick={() => selectCategory(c)}
                >
                  {c.name}
                </button>
              ))
              : tags.map((t) => (
                <button
                  key={t}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-xs transition-colors',
                    t === tag ? 'bg-accent text-on-accent' : 'bg-chip text-muted hover:text-content hover:bg-hover'
                  )}
                  onClick={() => setTag(t)}
                >
                  {t}
                </button>
              ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-5 py-2.5 mb-5 border-y border-black/5 dark:border-white/5 text-xs text-muted">
        <span className="text-faint">筛选</span>

        <select
          value={genre}
          onChange={(e) => setGenre(e.target.value)}
          className={cn('bg-transparent cursor-pointer focus:outline-none hover:text-content transition-colors', genre && 'text-accent font-medium')}
        >
          <option value="" className="bg-white dark:bg-zinc-900 text-content">类型</option>
          {FILTER_GENRES.map((g) => (
            <option key={g} value={g} className="bg-white dark:bg-zinc-900 text-content">{g}</option>
          ))}
        </select>

        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className={cn('bg-transparent cursor-pointer focus:outline-none hover:text-content transition-colors', country && 'text-accent font-medium')}
        >
          <option value="" className="bg-white dark:bg-zinc-900 text-content">地区</option>
          {FILTER_COUNTRIES.map((c) => (
            <option key={c} value={c} className="bg-white dark:bg-zinc-900 text-content">{c}</option>
          ))}
        </select>

        <select
          value={yearRange}
          onChange={(e) => setYearRange(e.target.value)}
          className={cn('bg-transparent cursor-pointer focus:outline-none hover:text-content transition-colors', yearRange && 'text-accent font-medium')}
        >
          <option value="" className="bg-white dark:bg-zinc-900 text-content">年代</option>
          {FILTER_YEARS.map((y) => (
            <option key={y.label} value={y.value} className="bg-white dark:bg-zinc-900 text-content">{y.label}</option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className={cn('bg-transparent cursor-pointer focus:outline-none hover:text-content transition-colors', sort !== 'U' && 'text-accent font-medium')}
        >
          {FILTER_SORTS.map((s) => (
            <option key={s.value} value={s.value} className="bg-white dark:bg-zinc-900 text-content">{s.label}</option>
          ))}
        </select>

        {hasAdvancedFilter && (
          <button onClick={resetFilters} className="text-xs text-faint hover:text-content underline underline-offset-2 ml-auto">
            重置筛选
          </button>
        )}
      </div>

      {query.isError && items.length === 0 ? (
        <div className="text-center text-sm text-faint py-8">
          <p>推荐内容加载失败</p>
          <button className="btn-ghost btn-sm mt-2" onClick={() => void query.refetch()}>重试</button>
        </div>
      ) : query.isLoading ? (
        <GridSkeleton />
      ) : items.length === 0 ? (
        <p className="text-center text-sm text-faint py-8">该筛选条件下暂无推荐内容</p>
      ) : (
        <div data-recommendation-grid className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-3.5">
          {items.map((item) => (
            <DoubanCard key={item.id} item={item} onClick={() => onPick(item.title)} />
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div ref={loadMoreRef} data-recommendation-more className="text-center text-sm text-muted py-6">
          {query.isFetchingNextPage ? (
            <p role="status">正在加载更多推荐...</p>
          ) : query.isFetchNextPageError ? (
            <div role="status">
              <p>加载更多失败，已加载内容仍可浏览</p>
              <button className="btn-ghost btn-sm mt-2" onClick={() => void query.fetchNextPage({ cancelRefetch: false })}>重试加载更多</button>
            </div>
          ) : query.hasNextPage ? (
            <button className="btn-ghost btn-sm" onClick={() => void query.fetchNextPage({ cancelRefetch: false })}>加载更多</button>
          ) : (
            <p role="status">已显示全部 {items.length} 部推荐</p>
          )}
        </div>
      )
      }
    </section >
  );
}

function BangumiView({ onPick }: { onPick: (title: string) => void }) {
  const [weekday, setWeekday] = useState<number | 'all'>('all');

  const query = useQuery({
    queryKey: ['bangumi-calendar'],
    queryFn: ({ signal }) => api.bangumiCalendar(signal),
  });

  let items: DoubanItem[] = [];
  if (query.data) {
    items = weekday === 'all'
      ? query.data.days.flatMap((d) => d.items)
      : (query.data.days.find((d) => d.weekday === weekday)?.items ?? []);
  }

  return (
    <section aria-label="新番放送推荐">
      <div className="flex flex-wrap gap-1.5 mb-4">
        <ChipButton active={weekday === 'all'} onClick={() => setWeekday('all')}>
          全部
        </ChipButton>
        {WEEKDAYS.map((name, i) => (
          <ChipButton key={name} active={weekday === i + 1} onClick={() => setWeekday(i + 1)}>
            {name}
          </ChipButton>
        ))}
      </div>

      {query.isError ? (
        <p className="text-center text-sm text-faint py-8">推荐内容加载失败，可稍后重试或在设置中关闭</p>
      ) : query.isLoading ? (
        <GridSkeleton />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-3.5">
          {items.map((item) => (
            <DoubanCard key={item.id} item={item} onClick={() => onPick(item.title)} />
          ))}
        </div>
      )}
    </section>
  );
}

const HOT_LISTS = [
  { id: 'douban_movie_weekly', label: '电影周榜' },
  { id: 'douban_tv_chinese', label: '国产剧' },
  { id: 'douban_tv_global', label: '海外剧周榜' },
  { id: 'douban_show_chinese', label: '国内综艺' },
  { id: 'douban_show_global', label: '海外综艺' },
  { id: 'baidu_teleplay', label: '百度热播剧' },
];

function HotListView({ onPick }: { onPick: (title: string) => void }) {
  const [listId, setListId] = useState(HOT_LISTS[0].id);

  const query = useQuery({
    queryKey: ['hot-list', listId],
    queryFn: ({ signal }) => api.hotList(listId, signal),
  });

  const items = query.data?.items ?? [];

  return (
    <section aria-label="影视榜单推荐">
      <div className="flex flex-wrap gap-1.5 mb-4">
        {HOT_LISTS.map((l) => (
          <ChipButton key={l.id} active={listId === l.id} onClick={() => setListId(l.id)}>
            {l.label}
          </ChipButton>
        ))}
      </div>

      {query.isError ? (
        <p className="text-center text-sm text-faint py-8">推荐内容加载失败，可稍后重试或在设置中关闭</p>
      ) : query.isLoading ? (
        <GridSkeleton />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-3.5">
          {items.map((item) => (
            <DoubanCard key={item.id} item={item} onClick={() => onPick(item.title)} />
          ))}
        </div>
      )}
    </section>
  );
}

function GridSkeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-3.5">
      {Array.from({ length: 14 }).map((_, i) => (
        <div key={i}>
          <div className="aspect-[2/3] rounded-lg bg-chip animate-pulse" />
          <div className="h-3 mt-2 rounded bg-chip animate-pulse" />
        </div>
      ))}
    </div>
  );
}

function ChipButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      className={cn(
        'px-2.5 py-1 rounded-full text-xs transition-colors',
        active ? 'bg-accent text-on-accent' : 'bg-chip text-muted hover:text-content hover:bg-hover'
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function TypeButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      className={cn('px-3.5 py-1.5 rounded-md text-sm transition-colors', active ? 'bg-accent text-on-accent' : 'text-muted hover:text-content')}
      onClick={onClick}
      aria-pressed={active}
    >
      {children}
    </button>
  );
}

// TMDB 筛选项配置（类型 ID / 地区编码 / 年份 / 排序）
const TMDB_GENRES = [
  { label: '剧情', value: '18' },
  { label: '喜剧', value: '35' },
  { label: '动作', value: '28' },
  { label: '爱情', value: '10749' },
  { label: '科幻', value: '878' },
  { label: '动画', value: '16' },
  { label: '悬疑', value: '9648' },
  { label: '惊悚', value: '53' },
  { label: '犯罪', value: '80' },
  { label: '奇幻', value: '14' },
];
const TMDB_COUNTRIES = [
  { label: '中国大陆', value: 'CN' },
  { label: '中国香港', value: 'HK' },
  { label: '中国台湾', value: 'TW' },
  { label: '美国', value: 'US' },
  { label: '日本', value: 'JP' },
  { label: '韩国', value: 'KR' },
  { label: '英国', value: 'GB' },
  { label: '新加坡', value: 'SG' },
];
const TMDB_YEARS = ['2026', '2025', '2024', '2023', '2022', '2021', '2020'];
const TMDB_SORTS = [
  { label: '排序（近期热度）', value: 'popularity.desc' },
  { label: '评分最高', value: 'vote_average.desc' },
  { label: '最新上映', value: 'primary_release_date.desc' },
];

/** TMDB 推荐视图：支持电影/剧集切换 + 类型/地区/年代/排序筛选 */
function TmdbView({ onPick }: { onPick: (title: string) => void }) {
  const store = useAppStore();
  const [type, setType] = useState<'movie' | 'tv'>('movie');
  const [genre, setGenre] = useState('');
  const [country, setCountry] = useState('');
  const [year, setYear] = useState('');
  const [sort, setSort] = useState('popularity.desc');
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // 控制设置弹窗状态及弹窗内的临时输入值
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [draftKey, setDraftKey] = useState('');
  const [draftApiBase, setDraftApiBase] = useState('');
  const [draftImgBase, setDraftImgBase] = useState('');
  const [draftProxy, setDraftProxy] = useState('');

  // 当切换到 TMDB 且未填写 API Key 时，自动弹出配置框
  useEffect(() => {
    if (!store.tmdbApiKey) {
      setDraftKey(store.tmdbApiKey || '');
      setDraftApiBase(store.tmdbApiBaseUrl || 'https://themoviedb.org');
      setDraftImgBase(store.tmdbImageBaseUrl || 'https://tmdb.org');
      setDraftProxy(store.tmdbProxyUrl || '');
      setShowConfigModal(true);
    }
  }, [store.tmdbApiKey, store.tmdbApiBaseUrl, store.tmdbImageBaseUrl, store.tmdbProxyUrl]);

  const handleOpenConfig = () => {
    setDraftKey(store.tmdbApiKey || '');
    setDraftApiBase(store.tmdbApiBaseUrl || 'https://themoviedb.org');
    setDraftImgBase(store.tmdbImageBaseUrl || 'https://tmdb.org');
    setDraftProxy(store.tmdbProxyUrl || '');
    setShowConfigModal(true);
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    store.updateSettings({
      tmdbApiKey: draftKey.trim(),
      tmdbApiBaseUrl: draftApiBase.trim() || 'https://themoviedb.org',
      tmdbImageBaseUrl: draftImgBase.trim() || 'https://tmdb.org',
      tmdbProxyUrl: draftProxy.trim(),
    });
    setShowConfigModal(false);
  };

  const hasFilter = Boolean(genre || country || year || sort !== 'popularity.desc');

  const query = useInfiniteQuery({
    queryKey: [
      'tmdb-scroll',
      type,
      genre,
      country,
      year,
      sort,
      store.tmdbApiKey,
      store.tmdbApiBaseUrl,
      store.tmdbImageBaseUrl,
      store.tmdbProxyUrl,
    ],
    enabled: Boolean(store.tmdbApiKey), // 未填 Key 前暂不发请求，等待弹窗填写
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({
        type,
        pageStart: String(pageParam),
        genres: genre,
        countries: country,
        year,
        sort,
      });
      const res = await fetch(`/api/tmdb?${params.toString()}`, {
        signal,
        headers: {
          'x-tmdb-key': store.tmdbApiKey || '',
          'x-tmdb-base-url': store.tmdbApiBaseUrl || '',
          'x-tmdb-image-base': store.tmdbImageBaseUrl || '',
          'x-tmdb-proxy': store.tmdbProxyUrl || '',
        },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '请求 TMDB 接口失败');
      }
      return res.json();
    },
    getNextPageParam: (last, pages, offset) => nextRecommendationOffset(last, pages, offset),
    retry: false,
  });

  const items = useMemo(() => mergeRecommendationPages(query.data?.pages ?? []), [query.data]);
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = query;

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasNextPage || isFetching || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void fetchNextPage({ cancelRefetch: false });
    }, { rootMargin: '600px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage, type, genre, country, year, sort]);

  return (
    <section aria-label="TMDB 影视推荐">
      {/* 第一行：电影 / 剧集切换 + 右侧设置按钮 */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-sm text-muted">分类</span>
          <div className="flex bg-chip rounded-full p-0.5">
            <button
              onClick={() => setType('movie')}
              className={cn(
                'px-3.5 py-1 text-xs rounded-full transition-all',
                type === 'movie' ? 'bg-accent text-on-accent font-medium shadow-sm' : 'text-muted hover:text-content'
              )}
            >
              电影
            </button>
            <button
              onClick={() => setType('tv')}
              className={cn(
                'px-3.5 py-1 text-xs rounded-full transition-all',
                type === 'tv' ? 'bg-accent text-on-accent font-medium shadow-sm' : 'text-muted hover:text-content'
              )}
            >
              剧集
            </button>
          </div>
        </div>

        {/* 手动唤起 TMDB 配置弹窗的按钮 */}
        <button
          type="button"
          onClick={handleOpenConfig}
          className="px-3 py-1 text-xs rounded-full bg-chip text-muted hover:text-content transition-colors"
        >
          ⚙️ TMDB 密钥 / 反代设置
        </button>
      </div>

      {/* 未配置 Key 时的友好提示条 */}
      {!store.tmdbApiKey && (
        <div className="mb-4 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-between text-xs">
          <span className="text-content">尚未配置 TMDB API Key，无法加载推荐列表。</span>
          <button
            type="button"
            onClick={handleOpenConfig}
            className="px-3 py-1.5 rounded-lg bg-accent text-on-accent font-medium"
          >
            立即配置
          </button>
        </div>
      )}

      {/* TMDB 配置弹窗 (Modal) */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-black/10 dark:border-white/10 p-5 shadow-2xl">
            <h3 className="text-base font-bold text-content mb-1">TMDB 数据源配置</h3>
            <p className="text-xs text-muted mb-4">
              配置保存在本地浏览器中。若无法直连官方接口，可填写反代或代理地址。
            </p>

            <form onSubmit={handleSaveConfig} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-content mb-1">
                  TMDB API Key <span className="text-red-500">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder="请输入 32 位 TMDB API Key (v3)"
                  className="w-full rounded-lg border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-content focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-content mb-1">
                  TMDB API 地址 / 反代地址
                </label>
                <input
                  type="text"
                  value={draftApiBase}
                  onChange={(e) => setDraftApiBase(e.target.value)}
                  placeholder="https://themoviedb.org"
                  className="w-full rounded-lg border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-content focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-content mb-1">
                  TMDB 图片地址 / 反代地址
                </label>
                <input
                  type="text"
                  value={draftImgBase}
                  onChange={(e) => setDraftImgBase(e.target.value)}
                  placeholder="https://tmdb.org"
                  className="w-full rounded-lg border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-content focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-content mb-1">
                  HTTP 代理地址（可选，本地网络无法直连时填写）
                </label>
                <input
                  type="text"
                  value={draftProxy}
                  onChange={(e) => setDraftProxy(e.target.value)}
                  placeholder="例如 http://127.0.0.1:7890"
                  className="w-full rounded-lg border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-content focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="px-4 py-2 rounded-lg bg-chip text-muted hover:text-content transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-accent text-on-accent font-medium shadow-sm"
                >
                  保存并加载
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 第二行：类型、地区、年代、排序下拉筛选 */}
      <div className="flex flex-wrap items-center gap-5 py-2.5 mb-5 border-y border-black/5 dark:border-white/5 text-xs text-muted">
        <span className="text-faint">筛选</span>

        <select
          value={genre}
          onChange={(e) => setGenre(e.target.value)}
          className={cn('bg-transparent cursor-pointer focus:outline-none hover:text-content transition-colors', genre && 'text-accent font-medium')}
        >
          <option value="" className="bg-white dark:bg-zinc-900 text-content">类型</option>
          {TMDB_GENRES.map((g) => (
            <option key={g.value} value={g.value} className="bg-white dark:bg-zinc-900 text-content">{g.label}</option>
          ))}
        </select>

        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className={cn('bg-transparent cursor-pointer focus:outline-none hover:text-content transition-colors', country && 'text-accent font-medium')}
        >
          <option value="" className="bg-white dark:bg-zinc-900 text-content">地区</option>
          {TMDB_COUNTRIES.map((c) => (
            <option key={c.value} value={c.value} className="bg-white dark:bg-zinc-900 text-content">{c.label}</option>
          ))}
        </select>

        <select
          value={year}
          onChange={(e) => setYear(e.target.value)}
          className={cn('bg-transparent cursor-pointer focus:outline-none hover:text-content transition-colors', year && 'text-accent font-medium')}
        >
          <option value="" className="bg-white dark:bg-zinc-900 text-content">年代</option>
          {TMDB_YEARS.map((y) => (
            <option key={y} value={y} className="bg-white dark:bg-zinc-900 text-content">{y}</option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className={cn('bg-transparent cursor-pointer focus:outline-none hover:text-content transition-colors', sort !== 'popularity.desc' && 'text-accent font-medium')}
        >
          {TMDB_SORTS.map((s) => (
            <option key={s.value} value={s.value} className="bg-white dark:bg-zinc-900 text-content">{s.label}</option>
          ))}
        </select>

        {hasFilter && (
          <button
            onClick={() => {
              setGenre('');
              setCountry('');
              setYear('');
              setSort('popularity.desc');
            }}
            className="text-xs text-faint hover:text-content underline underline-offset-2 ml-auto"
          >
            重置筛选
          </button>
        )}
      </div>

      {/* 海报网格 */}
      {query.isError && items.length === 0 ? (
        <div className="text-center text-sm text-faint py-8">
          <p>TMDB 内容加载失败，请检查服务端是否已配置 TMDB_API_KEY</p>
          <button className="btn-ghost btn-sm mt-2" onClick={() => void query.refetch()}>重试</button>
        </div>
      ) : query.isLoading ? (
        <GridSkeleton />
      ) : items.length === 0 ? (
        <p className="text-center text-sm text-faint py-8">该筛选条件下暂无内容</p>
      ) : (
        <div data-recommendation-grid className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 gap-3.5">
          {items.map((item) => (
            <DoubanCard key={item.id} item={item} onClick={() => onPick(item.title)} />
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div ref={loadMoreRef} data-recommendation-more className="text-center text-sm text-muted py-6">
          {query.isFetchingNextPage ? (
            <p role="status">正在加载更多推荐...</p>
          ) : query.hasNextPage ? (
            <button className="btn-ghost btn-sm" onClick={() => void query.fetchNextPage({ cancelRefetch: false })}>加载更多</button>
          ) : (
            <p role="status">已显示全部 {items.length} 部推荐</p>
          )}
        </div>
      )}
    </section>
  );
}

