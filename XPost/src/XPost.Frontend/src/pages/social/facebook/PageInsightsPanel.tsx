import { RefreshCw, BarChart2 } from 'lucide-react';
import { socialFmtNum } from './utils';
import type { SocialAccount } from './types';

interface PageInsightsPanelProps {
    fbAccounts: SocialAccount[];
    pageInsights: Record<string, unknown>[];
    pageInsightsLoading: boolean;
    loadPageInsights: () => Promise<void>;
}

export function PageInsightsPanel({ fbAccounts, pageInsights, pageInsightsLoading, loadPageInsights }: PageInsightsPanelProps) {
    const page = fbAccounts[0];

    const metrics = [
        { key: 'page_fans', label: 'Người theo dõi', color: 'bg-blue-500' },
        { key: 'page_fan_adds', label: 'Người dùng mới', color: 'bg-emerald-500' },
        { key: 'page_impressions', label: 'Lượt hiển thị', color: 'bg-violet-500' },
        { key: 'page_post_engagements', label: 'Tương tác bài viết', color: 'bg-amber-500' },
    ];

    const getMetricSeries = (key: string) =>
        pageInsights.map(row => ({ date: row['date'] as string, value: Number((row[key] as number) ?? 0) }));

    const MiniChart = ({ seriesKey, color }: { seriesKey: string; color: string }) => {
        const data = getMetricSeries(seriesKey);
        if (data.length === 0) return <div className="h-16 flex items-center justify-center text-xs text-gray-400">Chưa có dữ liệu</div>;
        const max = Math.max(...data.map(d => d.value), 1);
        return (
            <div className="flex items-end gap-0.5 h-16 mt-2">
                {data.map((d, i) => (
                    <div key={i} title={`${d.date}: ${d.value.toLocaleString()}`}
                        className={`flex-1 ${color} rounded-t opacity-80 hover:opacity-100 transition-opacity min-w-0`}
                        style={{ height: `${Math.max(4, (d.value / max) * 64)}px` }} />
                ))}
            </div>
        );
    };

    const totalFans = pageInsights.length > 0 ? Number((pageInsights[pageInsights.length - 1]['page_fans'] as number) ?? 0) : 0;
    const totalNewFans = pageInsights.reduce((s, r) => s + Number((r['page_fan_adds'] as number) ?? 0), 0);
    const totalImpressions = pageInsights.reduce((s, r) => s + Number((r['page_impressions'] as number) ?? 0), 0);
    const totalEngagements = pageInsights.reduce((s, r) => s + Number((r['page_post_engagements'] as number) ?? 0), 0);

    const summaryCards = [
        { label: 'Người theo dõi hiện tại', value: totalFans, color: 'text-blue-600', bg: 'bg-blue-50' },
        { label: 'Người dùng mới (kỳ)', value: totalNewFans, color: 'text-emerald-600', bg: 'bg-emerald-50' },
        { label: 'Tổng hiển thị', value: totalImpressions, color: 'text-violet-600', bg: 'bg-violet-50' },
        { label: 'Tổng tương tác', value: totalEngagements, color: 'text-amber-600', bg: 'bg-amber-50' },
    ];

    return (
        <div className="flex-1 overflow-auto bg-white p-5">
            <div className="flex items-center justify-between mb-5">
                <div>
                    <h3 className="text-lg font-bold text-gray-900">Insights trang</h3>
                    <p className="text-sm text-gray-500">{page?.accountName || 'Facebook Page'} · {pageInsights.length} ngày dữ liệu</p>
                </div>
                <button onClick={loadPageInsights} className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-sm rounded-md hover:bg-gray-50">
                    <RefreshCw className={`w-3.5 h-3.5 ${pageInsightsLoading ? 'animate-spin text-blue-500' : 'text-gray-500'}`} /> Làm mới
                </button>
            </div>

            {pageInsightsLoading ? (
                <div className="flex justify-center py-20"><div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>
            ) : pageInsights.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <BarChart2 className="w-16 h-16 text-gray-200 mb-4" />
                    <p className="text-gray-500 font-medium">Chưa có dữ liệu insights</p>
                    <p className="text-sm text-gray-400 mt-1">Nhấn "Làm mới" để tải dữ liệu từ Facebook API.</p>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                        {summaryCards.map(c => (
                            <div key={c.label} className={`${c.bg} rounded-xl p-4`}>
                                <p className="text-xs text-gray-500 font-medium">{c.label}</p>
                                <p className={`text-2xl font-bold mt-1 ${c.color}`}>{socialFmtNum(c.value)}</p>
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {metrics.map(m => (
                            <div key={m.key} className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                                <p className="text-sm font-semibold text-gray-800">{m.label}</p>
                                <MiniChart seriesKey={m.key} color={m.color} />
                                <div className="flex justify-between mt-1 text-[10px] text-gray-400">
                                    <span>{pageInsights[0]?.['date'] as string}</span>
                                    <span>{pageInsights[pageInsights.length - 1]?.['date'] as string}</span>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="mt-6 overflow-x-auto rounded-xl border border-gray-100">
                        <table className="w-full text-xs">
                            <thead className="bg-gray-50 border-b border-gray-100">
                                <tr>
                                    <th className="px-4 py-2.5 text-left font-semibold text-gray-600">Ngày</th>
                                    {metrics.map(m => <th key={m.key} className="px-4 py-2.5 text-right font-semibold text-gray-600">{m.label}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {[...pageInsights].reverse().map((row, i) => (
                                    <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                                        <td className="px-4 py-2 text-gray-600 tabular-nums">{row['date'] as string}</td>
                                        {metrics.map(m => (
                                            <td key={m.key} className="px-4 py-2 text-right tabular-nums text-gray-800">
                                                {socialFmtNum(Number((row[m.key] as number) ?? 0))}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}
