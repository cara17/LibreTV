// src/lib/tmdb.ts
export interface TmdbRecommendItem {
    id: string;
    title: string;
    rate: string;
    cover: string;
}

export async function fetchTmdbTrending(
    apiKey: string,
    mediaType: 'movie' | 'tv' = 'movie'
): Promise<TmdbRecommendItem[]> {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
        throw new Error('请先在「设置 → TMDB」中配置你的 TMDB API Key');
    }

    // 判断用户填的是长字符串 (v4 Bearer Token) 还是短字符串 (v3 API Key)
    const isV4Token = cleanKey.length > 40;
    const url = isV4Token
        ? `https://themoviedb.org{mediaType}/week?language=zh-CN`
        : `https://themoviedb.org{mediaType}/week?api_key=${encodeURIComponent(cleanKey)}&language=zh-CN`;

    const res = await fetch(url, {
        headers: isV4Token ? { Authorization: `Bearer ${cleanKey}` } : undefined,
        next: { revalidate: 3600 }, // 服务端按 URL 缓存 1 小时
    });

    if (res.status === 401) {
        throw new Error('TMDB API Key 无效或已过期，请检查设置');
    }
    if (!res.ok) {
        throw new Error(`TMDB 接口请求失败: HTTP ${res.status}`);
    }

    const data = await res.json();

    return (data.results || []).map((item: any) => ({
        id: String(item.id),
        title: item.title || item.name || '',
        rate: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
        cover: item.poster_path
            ? `https://tmdb.org{item.poster_path}`
            : '',
    }));
}
