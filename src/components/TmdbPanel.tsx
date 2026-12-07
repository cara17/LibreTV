// src/components/TmdbPanel.tsx
'use client';

import { useState } from 'react';
import { useAppStore } from '@/lib/store'; // 保持你刚才已经配对的导入路径不变

export function TmdbPanel() {
    // 直接从最外层读取这 5 个字段（没有 .settings）
    const recommendSource = useAppStore((s) => s.recommendSource);
    const storedApiKey = useAppStore((s) => s.tmdbApiKey);
    const storedApiBaseUrl = useAppStore((s) => s.tmdbApiBaseUrl);
    const storedImageBaseUrl = useAppStore((s) => s.tmdbImageBaseUrl);
    const storedProxyUrl = useAppStore((s) => s.tmdbProxyUrl);

    const [apiKey, setApiKey] = useState(storedApiKey || '');
    const [apiBaseUrl, setApiBaseUrl] = useState(
        storedApiBaseUrl || 'https://themoviedb.org'
    );
    const [imageBaseUrl, setImageBaseUrl] = useState(
        storedImageBaseUrl || 'https://tmdb.org'
    );
    const [proxyUrl, setProxyUrl] = useState(storedProxyUrl || '');

    const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
    const [testing, setTesting] = useState(false);

    const saveCurrent = () => {
        const next = {
            tmdbApiKey: apiKey.trim(),
            tmdbApiBaseUrl: apiBaseUrl.trim() || 'https://themoviedb.org',
            tmdbImageBaseUrl: imageBaseUrl.trim() || 'https://tmdb.org',
            tmdbProxyUrl: proxyUrl.trim(),
        };
        // 直接用 Zustand 自带的 setState 更新（只要是标准 Zustand store 100% 通用，不依赖自定义 action 名）
        useAppStore.setState(next);
        return next;
    };

    const handleSave = () => {
        saveCurrent();
        setStatusMsg({ type: 'ok', text: 'TMDB 配置已保存' });
        setTimeout(() => setStatusMsg(null), 2500);
    };

    const handleTest = async () => {
        const cfg = saveCurrent();
        if (!cfg.tmdbApiKey) {
            setStatusMsg({ type: 'err', text: '请先填写 TMDB API Key' });
            return;
        }

        setTesting(true);
        setStatusMsg(null);
        try {
            const headers: Record<string, string> = {
                'x-tmdb-key': cfg.tmdbApiKey,
                'x-tmdb-base-url': cfg.tmdbApiBaseUrl,
                'x-tmdb-image-base': cfg.tmdbImageBaseUrl,
            };
            if (cfg.tmdbProxyUrl) headers['x-tmdb-proxy'] = cfg.tmdbProxyUrl;

            const res = await fetch('/api/tmdb?type=movie&pageStart=0', { headers });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

            setStatusMsg({
                type: 'ok',
                text: `连接成功！已获取到 ${Array.isArray(data.items) ? data.items.length : 0} 条影视数据`,
            });
        } catch (err: any) {
            setStatusMsg({ type: 'err', text: err?.message || '连接失败，请检查 Key 或代理设置' });
        } finally {
            setTesting(false);
        }
    };

    const isActive = recommendSource === 'tmdb';

    return (
        <div className="space-y-4">
            {/* 1. 设为首页推荐数据源 */}
            <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div className="space-y-0.5">
                    <div className="text-sm font-medium">首页推荐源：TMDB</div>
                    <div className="text-xs text-muted-foreground">
                        {isActive ? '当前首页正在展示 TMDB 推荐内容' : '启用后首页将使用 TMDB 作为推荐数据源'}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        saveCurrent();
                        useAppStore.setState({
                            recommendSource: 'tmdb',
                            recommendSourceTouched: true,
                        });
                    }}
                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${isActive
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background hover:bg-muted border-border'
                        }`}
                >
                    {isActive ? '当前使用中' : '设为首页源'}
                </button>
            </div>

            {/* 2. 4 个参数表单 */}
            <div className="space-y-3 rounded-lg border border-border p-3">
                <div className="space-y-1">
                    <label className="text-xs font-medium">
                        TMDB API Key <span className="text-red-500">*</span>
                    </label>
                    <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="支持 v3 API Key 或 v4 Read Access Token"
                        className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                    />
                </div>

                <div className="space-y-1">
                    <label className="text-xs font-medium">API 地址（支持自定义反代）</label>
                    <input
                        type="text"
                        value={apiBaseUrl}
                        onChange={(e) => setApiBaseUrl(e.target.value)}
                        placeholder="https://themoviedb.org"
                        className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                    />
                </div>

                <div className="space-y-1">
                    <label className="text-xs font-medium">图片地址（支持自定义反代）</label>
                    <input
                        type="text"
                        value={imageBaseUrl}
                        onChange={(e) => setImageBaseUrl(e.target.value)}
                        placeholder="https://tmdb.org"
                        className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                    />
                </div>

                <div className="space-y-1">
                    <label className="text-xs font-medium">服务端 HTTP 代理（可选）</label>
                    <input
                        type="text"
                        value={proxyUrl}
                        onChange={(e) => setProxyUrl(e.target.value)}
                        placeholder="例如：http://127.0.0.1:7897"
                        className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                    />
                </div>

                {statusMsg && (
                    <div
                        className={`rounded-md px-3 py-2 text-xs ${statusMsg.type === 'ok'
                                ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                                : 'bg-red-500/10 text-red-500 border border-red-500/20'
                            }`}
                    >
                        {statusMsg.text}
                    </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={handleTest}
                        disabled={testing}
                        className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs hover:bg-muted disabled:opacity-50"
                    >
                        {testing ? '测试中...' : '保存并测试'}
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        className="rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
                    >
                        保存配置
                    </button>
                </div>
            </div>
        </div>
    );
}
