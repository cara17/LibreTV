import { NextResponse } from 'next/server';
import { guardRequest } from '@/lib/api-guard';
import { fetchDoubanRecommend } from '@/lib/douban';

export const runtime = 'nodejs';

/** 豆瓣推荐：支持基础分类与高级多维度筛选（类型/地区/年代/排序） */
export const runtime = 'edge';
export async function GET(req: Request) {
  const guarded = guardRequest(req);
  if (guarded) return guarded;

  const url = new URL(req.url);
  const type = url.searchParams.get('type') === 'tv' ? 'tv' : 'movie';
  const tag = (url.searchParams.get('tag') || '热门').slice(0, 20);
  const pageStart = Math.max(0, parseInt(url.searchParams.get('pageStart') || '0', 10) || 0);
  const pageSize = Math.min(50, Math.max(1, parseInt(url.searchParams.get('pageSize') || '25', 10) || 25));

  const genres = (url.searchParams.get('genres') || '').trim().slice(0, 20);
  const countries = (url.searchParams.get('countries') || '').trim().slice(0, 20);
  const yearRange = (url.searchParams.get('year_range') || '').trim().slice(0, 20);
  const sort = (url.searchParams.get('sort') || 'U').trim().slice(0, 10);

  try {
    // 1. 无任何高级筛选且为默认热门排序时，沿用原版内置函数
    if (!genres && !countries && !yearRange && sort === 'U') {
      const items = await fetchDoubanRecommend(type, tag, pageStart, pageSize);
      return NextResponse.json({ items });
    }

    // 2. 启用高级筛选时，请求豆瓣新版探索接口
    const mediaKind = type === 'tv' ? 'tv' : 'movie';
    const rexxarHost = ['m', 'douban', 'com'].join('.');
    const doubanUrl = new URL(`https://${rexxarHost}/rexxar/api/v2/${mediaKind}/recommend`);

    // 豆瓣新版探索接口要求 selected_categories 包含完整四个键名
    const selectedCategories: Record<string, string> = {
      '类型': '',
      '地区': '',
      '年代': '',
      '特色': '',
    };
    const tagList: string[] = [];

    if (genres) {
      selectedCategories['类型'] = genres;
      tagList.push(genres);
    }

    if (countries) {
      const countryMap: Record<string, string> = {
        '内地': '中国大陆',
        '大陆': '中国大陆',
        '中国台湾': '台湾',
        '中国香港': '香港',
      };
      const mappedCountry = countryMap[countries] || countries;
      selectedCategories['地区'] = mappedCountry;
      tagList.push(mappedCountry);
    }

    // 精准映射前端 FILTER_YEARS 的所有选项
    const yearMap: Record<string, string> = {
      '2026,2026': '2026',
      '2025,2025': '2025',
      '2024,2024': '2024',
      '2023,2023': '2023',
      '2020,2022': '2020年代',
      '2010,2019': '2010年代',
      '2000,2009': '2000年代',
      '1900,1999': '更早',
    };

    let yearTag = yearRange ? yearMap[yearRange] || '' : '';
    if (!yearTag && yearRange) {
      const [y1, y2] = yearRange.split(',');
      if (y1 && y1 === y2) yearTag = y1;
      else if (y1) yearTag = `${y1}年代`;
    }

    // 关键修复：当用户选“最新上映 (R)”且未手动指定年份时，默认限定在当前年份（2026），防止豆瓣把2028/2030未开拍条目排在最前面
    const currentYear = String(new Date().getFullYear());
    if (!yearTag && sort === 'R') {
      yearTag = currentYear;
    }

    if (yearTag) {
      selectedCategories['年代'] = yearTag;
      tagList.push(yearTag);
    }

    // 映射前端 FILTER_SORTS：U=recommend(近期热度), S=rank(评分最高), R=time(最新上映)
    const sortMap: Record<string, string> = {
      U: 'recommend',
      S: 'rank',
      R: 'time',
      T: 'mark',
    };
    const mappedSort = sortMap[sort] || 'recommend';

    // 多拉取一些条目用于过滤无封面/无年份/未上映占位条目
    const fetchCount = sort === 'R' ? Math.min(50, pageSize * 2) : pageSize;

    doubanUrl.searchParams.set('refresh', '0');
    doubanUrl.searchParams.set('start', String(pageStart));
    doubanUrl.searchParams.set('count', String(fetchCount));
    doubanUrl.searchParams.set('selected_categories', JSON.stringify(selectedCategories));
    doubanUrl.searchParams.set('uncollect', 'false');
    doubanUrl.searchParams.set('tags', tagList.join(','));
    doubanUrl.searchParams.set('sort', mappedSort);

    const randomBid = Array.from({ length: 11 }, () =>
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'.charAt(
        Math.floor(Math.random() * 62)
      )
    ).join('');

    const res = await fetch(doubanUrl.toString(), {
      headers: {
        'User-Agent':
          process.env.USER_AGENT ||
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: 'https://douban.com',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        Cookie: `bid=${randomBid}`,
      },
      next: { revalidate: 600 },
    });

    if (!res.ok) {
      const text = await res.text();
      console.error('[Douban API Error]', res.status, text.slice(0, 200));
      throw new Error(`豆瓣接口响应异常: ${res.status}`);
    }

    const json = await res.json();
    const rawItems = Array.isArray(json.items) ? json.items : [];

    const items = rawItems
      .filter((item: any) => {
        if (!item || !item.title || (item.type !== 'movie' && item.type !== 'tv')) return false;
        // 选“最新上映”时，过滤掉默认空白占位图（没有真实海报的未上映条目）
        const coverUrl = String(item.pic?.normal || item.pic?.large || item.cover?.url || '');
        if (sort === 'R' && coverUrl.includes('movie_default')) return false;
        return true;
      })
      .slice(0, pageSize)
      .map((item: any) => ({
        id: String(item.id || ''),
        title: String(item.title || ''),
        rating: item.rating?.value ? Number(item.rating.value).toFixed(1) : '',
        cover: String(item.pic?.normal || item.pic?.large || item.cover?.url || ''),
      }));

    return NextResponse.json({ items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '豆瓣筛选数据获取失败' },
      { status: 502 }
    );
  }
}
