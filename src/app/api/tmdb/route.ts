import { NextResponse } from 'next/server';
import { guardRequest } from '@/lib/api-guard';
import { ProxyAgent, fetch as undiciFetch } from 'undici';

export const runtime = 'nodejs';

export const runtime = 'edge';
export async function GET(req: Request) {
    const guarded = guardRequest(req);
    if (guarded) return guarded;

    const apiKey = req.headers.get('x-tmdb-key')?.trim() || process.env.TMDB_API_KEY;
    if (!apiKey) {
        return NextResponse.json({ error: '未配置 TMDB API Key' }, { status: 401 });
    }

    let rawApiBase = req.headers.get('x-tmdb-base-url')?.trim() || 'https://themoviedb.org';
    rawApiBase = rawApiBase.replace('://themoviedb.org', '://api.themoviedb.org');
    const apiBase = rawApiBase.replace(/\/+$/, '');

    let rawImgBase = req.headers.get('x-tmdb-image-base')?.trim() || 'https://tmdb.org';
    rawImgBase = rawImgBase.replace('://tmdb.org', '://image.tmdb.org');
    const imgBase = rawImgBase.replace(/\/+$/, '');

    const proxyUrl = req.headers.get('x-tmdb-proxy')?.trim() || process.env.HTTPS_PROXY || '';

    const url = new URL(req.url);
    const type = url.searchParams.get('type') === 'tv' ? 'tv' : 'movie';
    const page = Math.max(1, Math.floor((parseInt(url.searchParams.get('pageStart') || '0', 10) || 0) / 20) + 1);
    const genre = url.searchParams.get('genres') || '';
    const region = url.searchParams.get('countries') || '';
    const year = url.searchParams.get('year') || '';
    const sort = url.searchParams.get('sort') || 'popularity.desc';

    const isV4Token = apiKey.length > 40;
    const tmdbUrl = new URL(`${apiBase}/discover/${type}`);
    if (!isV4Token) {
        tmdbUrl.searchParams.set('api_key', apiKey);
    }
    tmdbUrl.searchParams.set('language', 'zh-CN');
    tmdbUrl.searchParams.set('page', String(page));
    tmdbUrl.searchParams.set('sort_by', sort);
    if (genre) tmdbUrl.searchParams.set('with_genres', genre);
    if (region) tmdbUrl.searchParams.set('with_origin_country', region);
    if (year) {
        tmdbUrl.searchParams.set(type === 'movie' ? 'primary_release_year' : 'first_air_date_year', year);
    }

    try {
        const fetchOptions: any = {
            headers: isV4Token ? { Authorization: `Bearer ${apiKey}` } : undefined,
        };
        if (proxyUrl) {
            fetchOptions.dispatcher = new ProxyAgent(proxyUrl);
        }

        const res = await undiciFetch(tmdbUrl.toString(), fetchOptions);
        if (!res.ok) throw new Error(`TMDB 接口异常: ${res.status}`);
        const json = (await res.json()) as any;

        const items = (json.results || []).map((item: any) => ({
            id: String(item.id),
            title: String(item.title || item.name || ''),
            rating: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
            cover: item.poster_path ? `${imgBase}/w500${item.poster_path}` : '',
        }));

        return NextResponse.json({ items });
    } catch (err: any) {
        const causeCode = err?.cause?.code || err?.cause?.message || '';
        return NextResponse.json(
            { error: causeCode ? `fetch failed (${causeCode})` : 'fetch failed' },
            { status: 502 }
        );
    }
}
