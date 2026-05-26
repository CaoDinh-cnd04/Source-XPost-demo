import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../lib/axios';
import {
    BarChart3, CalendarDays, ChevronDown, ChevronRight, ClipboardList, DollarSign,
    Facebook, FileText, Grid3X3, Info, Instagram, ListChecks, Loader2, MessageCircle,
    MousePointerClick, RefreshCw, Rocket, Search, Share2, Target, ThumbsUp, Users
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { SocialAccount } from './facebook/types';
import { resolveMediaUrl } from './facebook/utils';

interface InsightSeriesRow {
    date?: string | null;
    views: number;
    reach: number;
    visits: number;
    engagements: number;
    follows: number;
    unfollows: number;
}

interface RecentContent {
    id: string;
    text: string;
    imageUrl?: string | null;
    permalink?: string | null;
    createdTime: string;
    views: number;
    likesAndReactions: number;
    comments: number;
    shares: number;
}

interface BusinessInsightsResponse {
    page: {
        id: string;
        accountName: string;
        accountIdentifier: string;
        avatarUrl?: string | null;
    };
    since: string;
    until: string;
    cards: {
        views: { total: number; viewers: number; fromFollowers: number; fromNonFollowers: number };
        follows: { total: number; unfollows: number; net: number; current: number };
        visits: { total: number };
        engagements: { total: number; fromFollowers: number; fromNonFollowers: number };
        video: { threeSecondViews: number; watchTime: number };
        conversations: { started: number; newContacts: number; responseRate: number };
        conversions: { orders: number; leads: number; appointments: number };
    };
    weeklyPlan: {
        completed: number;
        total: number;
        tasks: { label: string; done: number; total: number }[];
    };
    series: InsightSeriesRow[];
    recentContent: RecentContent[];
}

const navGroups = [
    {
        items: [
            { key: 'overview', label: 'Tổng quan', icon: <BarChart3 className="h-5 w-5" /> },
            { key: 'plan', label: 'Kế hoạch', icon: <ListChecks className="h-5 w-5" /> },
            { key: 'results', label: 'Kết quả', icon: <ClipboardList className="h-5 w-5" /> },
            { key: 'audience', label: 'Đối tượng', icon: <Users className="h-5 w-5" /> },
            { key: 'messages', label: 'Nhắn tin', icon: <MessageCircle className="h-5 w-5" /> },
            { key: 'compare', label: 'So sánh', icon: <Search className="h-5 w-5" /> },
        ],
    },
    {
        title: 'Nội dung',
        items: [
            { key: 'content-overview', label: 'Tổng quan', icon: <FileText className="h-5 w-5" /> },
            { key: 'content', label: 'Nội dung', icon: <Grid3X3 className="h-5 w-5" /> },
            { key: 'ads', label: 'Quảng cáo', icon: <Rocket className="h-5 w-5" /> },
        ],
    },
    {
        title: 'Thu nhập',
        items: [
            { key: 'earnings', label: 'Earnings', icon: <DollarSign className="h-5 w-5" /> },
        ],
    },
];


function ymd(date: Date) {
    return date.toISOString().slice(0, 10);
}

function fmt(n?: number) {
    return Number(n || 0).toLocaleString('vi-VN');
}

function fmtDate(d: string) {
    return new Date(d).toLocaleDateString('vi-VN', { day: 'numeric', month: 'long' });
}

function fmtDuration(seconds?: number) {
    if (!seconds) return '0 giây';
    const s = Math.round(seconds);
    if (s < 60) return `${s} giây`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} phút ${s % 60} giây`;
    return `${Math.floor(m / 60)} giờ ${m % 60} phút`;
}

function Sparkline({ rows, field }: { rows: InsightSeriesRow[]; field: keyof InsightSeriesRow }) {
    const points = useMemo(() => {
        const values = rows.map(r => Number(r[field] || 0));
        const max = Math.max(1, ...values);
        return values.map((v, i) => {
            const x = values.length <= 1 ? 0 : (i / (values.length - 1)) * 180;
            const y = 54 - (v / max) * 44;
            return `${x},${y}`;
        }).join(' ');
    }, [field, rows]);

    return (
        <svg viewBox="0 0 180 60" className="h-16 w-48 text-sky-300" aria-hidden="true">
            <polyline fill="none" stroke="currentColor" strokeWidth="2.5" points={points || '0,54 180,54'} />
        </svg>
    );
}

function MetricCard({
    title, label, value, rows, field, children, onClick,
}: {
    title: string;
    label: string;
    value: number;
    rows: InsightSeriesRow[];
    field: keyof InsightSeriesRow;
    children?: ReactNode;
    onClick?: () => void;
}) {
    return (
        <button onClick={onClick} className="min-h-56 rounded border border-slate-300 bg-white p-5 text-left hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h3 className="text-xl font-bold text-slate-950">{title}</h3>
                    <p className="mt-3 flex items-center gap-1 text-sm text-slate-800">{label}<Info className="h-3.5 w-3.5 text-slate-500" /></p>
                    <p className="mt-2 text-4xl font-light text-slate-950">{fmt(value)}</p>
                </div>
                <ChevronRight className="mt-1 h-5 w-5 text-slate-900" />
            </div>
            <div className="mt-2 flex items-end justify-end"><Sparkline rows={rows} field={field} /></div>
            <div className="mt-3 space-y-2 text-base text-slate-900">{children}</div>
        </button>
    );
}

export default function FacebookInsights() {
    const navigate = useNavigate();
    const [accounts, setAccounts] = useState<SocialAccount[]>([]);
    const [selectedPlatform, setSelectedPlatform] = useState<1 | 3>(1);
    const [selectedPage, setSelectedPage] = useState('');
    const [isPlatformMenuOpen, setIsPlatformMenuOpen] = useState(false);
    const [days, setDays] = useState(28);
    const [data, setData] = useState<BusinessInsightsResponse | null>(null);
    const [loading, setLoading] = useState(false);
    const [selectedCard, setSelectedCard] = useState<string | null>(null);

    const platformOptions = [
        { value: 1 as const, label: 'Facebook', icon: <Facebook className="h-5 w-5 text-blue-600" /> },
        { value: 3 as const, label: 'Instagram', icon: <Instagram className="h-5 w-5 text-pink-600" /> },
    ];
    const selectedPlatformOption = platformOptions.find(p => p.value === selectedPlatform) ?? platformOptions[0];

    const range = useMemo(() => {
        const until = new Date();
        const since = new Date();
        since.setDate(until.getDate() - (days - 1));
        return { since: ymd(since), until: ymd(until) };
    }, [days]);

    useEffect(() => {
        api.get('/socialaccounts').then(res => {
            const socialAccounts = (res.data || []).filter((a: SocialAccount) => a.platform === 1 || a.platform === 3);
            setAccounts(socialAccounts);
            setSelectedPlatform(prev => socialAccounts.some((a: SocialAccount) => a.platform === prev) ? prev : (socialAccounts[0]?.platform === 3 ? 3 : 1));
        }).catch(() => toast.error('Không thể tải danh sách Page Facebook.'));
    }, []);

    const platformAccounts = useMemo(
        () => accounts.filter(a => a.platform === selectedPlatform),
        [accounts, selectedPlatform]
    );

    useEffect(() => {
        const currentExists = platformAccounts.some(a => a.accountIdentifier === selectedPage);
        if (!currentExists) {
            setSelectedPage(platformAccounts[0]?.accountIdentifier || '');
            setData(null);
        }
    }, [platformAccounts, selectedPage]);

    const load = useCallback(async () => {
        if (!selectedPage) return;
        setLoading(true);
        try {
            const platformPath = selectedPlatform === 3 ? 'instagram' : 'facebook';
            const res = await api.get<BusinessInsightsResponse>(`/social/${platformPath}/${selectedPage}/business-insights`, {
                params: range,
            });
            setData(res.data);
        } catch (err: any) {
            toast.error(err.response?.data?.detail || 'Không thể tải thông tin chi tiết từ Facebook.');
        } finally {
            setLoading(false);
        }
    }, [range, selectedPage, selectedPlatform]);

    useEffect(() => { load(); }, [load]);

    const page = data?.page ?? platformAccounts.find(a => a.accountIdentifier === selectedPage);
    const cards = data?.cards;
    const series = data?.series || [];
    const plan = data?.weeklyPlan;
    const planPct = plan ? Math.min(100, Math.round((plan.completed / Math.max(1, plan.total)) * 100)) : 0;
    const handleNavAction = (key: string) => {
        const routeByKey: Record<string, string> = {
            plan: '/social?tab=compose',
            messages: '/social?tab=inbox',
            'content-overview': '/social?tab=posts',
            content: '/social?tab=posts',
            ads: '/social?tab=compose',
        };
        const route = routeByKey[key];
        if (route) {
            navigate(route);
            return;
        }
        setSelectedCard(key);
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-[#fff7f7] via-[#eef4ff] to-[#e7f7f3] -m-4 md:-m-8">
            <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur px-7 py-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-slate-950">Thông tin chi tiết</h1>
                        <p className="text-sm text-slate-600">Xem hiệu quả và hơn thế nữa.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setIsPlatformMenuOpen(o => !o)}
                                className="flex h-11 min-w-44 items-center gap-3 rounded border border-slate-300 bg-white px-3 text-left text-sm text-slate-800 shadow-sm hover:bg-slate-50"
                            >
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-50">
                                    {selectedPlatformOption.icon}
                                </span>
                                <span className="flex-1 font-medium">{selectedPlatformOption.label}</span>
                                <ChevronDown className="h-4 w-4 text-slate-700" />
                            </button>
                            {isPlatformMenuOpen && (
                                <div className="absolute left-0 top-12 z-30 w-64 rounded border border-slate-200 bg-white p-1 shadow-xl">
                                    {platformOptions.map(option => (
                                        <button
                                            key={option.value}
                                            type="button"
                                            onClick={() => {
                                                setSelectedPlatform(option.value);
                                                setSelectedPage('');
                                                setData(null);
                                                setIsPlatformMenuOpen(false);
                                            }}
                                            className={`flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-base ${selectedPlatform === option.value ? 'bg-sky-100 text-slate-950' : 'text-slate-700 hover:bg-slate-50'}`}
                                        >
                                            <span className={`h-7 w-7 rounded-full border ${selectedPlatform === option.value ? 'border-sky-500 bg-white ring-4 ring-sky-100' : 'border-slate-300'}`}>
                                                {selectedPlatform === option.value && <span className="m-1.5 block h-3.5 w-3.5 rounded-full bg-sky-600" />}
                                            </span>
                                            {option.icon}
                                            <span>{option.label}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                        <label className="flex h-11 min-w-64 items-center gap-2 rounded border border-slate-300 bg-white px-3 text-sm text-slate-800 shadow-sm">
                            {selectedPlatform === 3 ? <Instagram className="h-5 w-5 text-pink-600" /> : <Facebook className="h-5 w-5 text-blue-600" />}
                            <select value={selectedPage} onChange={e => { setSelectedPage(e.target.value); setData(null); }} className="min-w-0 flex-1 bg-transparent outline-none">
                                {platformAccounts.map(a => <option key={a.id} value={a.accountIdentifier}>{a.accountName}</option>)}
                            </select>
                            <ChevronDown className="h-4 w-4" />
                        </label>
                        <label className="flex h-11 items-center gap-2 rounded border border-slate-300 bg-white px-3 text-sm text-slate-600">
                            <CalendarDays className="h-4 w-4" />
                            <select value={days} onChange={e => setDays(Number(e.target.value))} className="bg-transparent outline-none">
                                <option value={7}>7 ngày qua</option>
                                <option value={28}>28 ngày qua</option>
                                <option value={90}>90 ngày qua</option>
                            </select>
                        </label>
                        <button onClick={load} className="h-11 rounded border border-slate-300 bg-white px-3 text-slate-700 hover:bg-slate-50" title="Làm mới">
                            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
                        </button>
                        {page?.avatarUrl ? (
                            <img src={resolveMediaUrl(page.avatarUrl)} className="h-10 w-10 rounded-full border border-white object-cover shadow" alt="" />
                        ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white bg-white shadow">
                                {selectedPlatform === 3 ? <Instagram className="h-5 w-5 text-pink-600" /> : <Facebook className="h-5 w-5 text-blue-600" />}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)]">
                <aside className="px-6 py-8">
                    <nav className="space-y-7">
                        {navGroups.map((group, gi) => (
                            <div key={gi}>
                                {group.title && <p className="mb-3 px-3 text-sm text-slate-600">{group.title}</p>}
                                <div className="space-y-1">
                                    {group.items.map(item => (
                                        <button key={item.key} onClick={() => handleNavAction(item.key)}
                                            className={`flex w-full items-center gap-3 rounded px-3 py-3 text-left font-semibold ${selectedCard === item.key || (!selectedCard && item.key === 'overview') ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-white/70'}`}>
                                            {item.icon}<span>{item.label}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </nav>
                </aside>

                <main className="min-w-0 px-5 py-6">
                    <section className="rounded bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">Kế hoạch hằng tuần <Info className="h-4 w-4" /> <span className="rounded-full border border-slate-300 px-2 py-0.5 text-xs font-medium">Còn 2 ngày</span></h2>
                                <p className="mt-1 text-sm text-slate-600">Hãy hoàn thành những nhiệm vụ được đề xuất để chuẩn bị hành trang gặt hái thành công cho doanh nghiệp bạn.</p>
                            </div>
                            <button onClick={() => navigate('/social?tab=compose')} className="rounded border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">Xem toàn bộ kế hoạch</button>
                        </div>
                        <p className="mt-6 font-bold text-slate-900">★ Tuyệt quá, bạn đã hoàn thành mục tiêu hằng tuần!</p>
                        <div className="mt-4 h-2 rounded-full bg-slate-200"><div className="h-2 rounded-full bg-emerald-700" style={{ width: `${planPct}%` }} /></div>
                        <p className="mt-4 text-sm text-slate-600">Đã hoàn tất {plan?.completed ?? 0}/{plan?.total ?? 0} nhiệm vụ</p>
                        <div className="mt-4 grid gap-3 md:grid-cols-3">
                            {(plan?.tasks || []).map(task => (
                                <button key={task.label} onClick={() => navigate('/social?tab=compose')} className="flex items-center justify-between rounded border border-slate-300 px-4 py-3 hover:bg-slate-50">
                                    <span>{task.label}</span><strong>{task.done}/{task.total}</strong>
                                </button>
                            ))}
                        </div>
                    </section>

                    <section className="mt-5 rounded bg-white p-5 shadow-sm">
                        <h2 className="flex items-center gap-2 text-xl font-bold text-slate-950">
                            {selectedPlatform === 3 ? <Instagram className="h-5 w-5 text-pink-600" /> : <Facebook className="h-5 w-5 text-blue-600" />}
                            Hiệu quả
                        </h2>
                        <p className="mt-1 text-sm text-slate-900">{data ? `${fmtDate(data.since)} - ${fmtDate(data.until)}` : ''}</p>
                        {loading && !data ? (
                            <div className="flex h-72 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>
                        ) : (
                            <div className="mt-5 grid gap-4 xl:grid-cols-2">
                                <MetricCard title="Lượt xem" label="Tổng số lần nội dung trang xuất hiện trên màn hình" value={cards?.views.total || 0} rows={series} field="views" onClick={() => setSelectedCard('views')}>
                                    <p>Người xem duy nhất <strong>{fmt(cards?.views.viewers)}</strong></p>
                                    <hr />
                                    <p>Từ người theo dõi <strong>{fmt(cards?.views.fromFollowers)}</strong></p>
                                    <p>Từ người chưa theo dõi <strong>{fmt(cards?.views.fromNonFollowers)}</strong></p>
                                </MetricCard>
                                <MetricCard title="Lượt theo dõi" label="Lượt theo dõi mới trong kỳ" value={cards?.follows.total || 0} rows={series} field="follows" onClick={() => setSelectedCard('follows')}>
                                    <p>Lượt bỏ theo dõi <strong>{fmt(cards?.follows.unfollows)}</strong></p>
                                    <p>Tăng ròng <strong>{(cards?.follows.net ?? 0) >= 0 ? '+' : ''}{fmt(cards?.follows.net)}</strong></p>
                                    {(cards?.follows.current ?? 0) > 0 && <p>Tổng người theo dõi <strong>{fmt(cards?.follows.current)}</strong></p>}
                                </MetricCard>
                                <MetricCard title="Lượt truy cập" label={`Lượt xem trang trên ${selectedPlatformOption.label}`} value={cards?.visits.total || 0} rows={series} field="visits" onClick={() => setSelectedCard('visits')} />
                                <MetricCard title="Lượt tương tác" label="Lượt tương tác với bài đăng" value={cards?.engagements.total || 0} rows={series} field="engagements" onClick={() => setSelectedCard('engagements')} />
                                <MetricCard title="Video và thước phim" label="Lượt xem video ít nhất 3 giây" value={cards?.video.threeSecondViews || 0} rows={series} field="views" onClick={() => setSelectedCard('video')}>
                                    <p>Tổng thời gian xem <strong>{fmtDuration(cards?.video.watchTime)}</strong></p>
                                </MetricCard>
                                <MetricCard title="Cuộc trò chuyện" label="Cuộc trò chuyện mới qua Messenger" value={cards?.conversations.started || 0} rows={series} field="engagements" onClick={() => setSelectedCard('messages')} />
                                <MetricCard title="Lượt chuyển đổi" label="Đơn đặt hàng đã tạo" value={cards?.conversions.orders || 0} rows={series} field="visits" onClick={() => setSelectedCard('conversions')}>
                                    <p>Khách hàng tiềm năng <strong>{fmt(cards?.conversions.leads)}</strong></p>
                                    <p>Cuộc hẹn đã tạo <strong>{fmt(cards?.conversions.appointments)}</strong></p>
                                </MetricCard>
                            </div>
                        )}
                    </section>

                    <section className="mt-5 rounded bg-white p-5 shadow-sm">
                        <div className="flex items-center justify-between">
                            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
                                {selectedPlatform === 3 ? <Instagram className="h-5 w-5 text-pink-600" /> : <Facebook className="h-5 w-5 text-blue-600" />}
                                Nội dung mới đây
                            </h2>
                            <button onClick={() => navigate('/social?tab=posts')} className="rounded border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">Xem tất cả nội dung</button>
                        </div>
                        <div className="mt-5 grid gap-4 md:grid-cols-3">
                            {(data?.recentContent || []).map(item => (
                                <a key={item.id} href={item.permalink || '#'} target="_blank" rel="noreferrer" className="overflow-hidden rounded border border-slate-300 bg-white hover:border-slate-500">
                                    <div className="aspect-square bg-slate-100">
                                        {item.imageUrl ? <img src={resolveMediaUrl(item.imageUrl)} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-slate-400"><FileText className="h-12 w-12" /></div>}
                                    </div>
                                    <div className="p-3">
                                        <h3 className="line-clamp-2 min-h-12 font-bold text-slate-900">{item.text}</h3>
                                        <p className="mt-2 text-sm text-slate-600">{fmtDate(item.createdTime)}</p>
                                        <div className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-700">
                                            <span className="flex items-center gap-1"><MousePointerClick className="h-4 w-4" />{fmt(item.views)}</span>
                                            <span className="flex items-center gap-1"><ThumbsUp className="h-4 w-4" />{fmt(item.likesAndReactions)}</span>
                                            <span className="flex items-center gap-1"><MessageCircle className="h-4 w-4" />{fmt(item.comments)}</span>
                                            <span className="flex items-center gap-1"><Share2 className="h-4 w-4" />{fmt(item.shares)}</span>
                                        </div>
                                    </div>
                                </a>
                            ))}
                        </div>
                        {data && data.recentContent.length === 0 && (
                            <div className="py-20 text-center text-slate-500">
                                <Target className="mx-auto h-12 w-12 text-slate-300" />
                                <p className="mt-3">Không có hoạt động nào trong khoảng ngày này.</p>
                            </div>
                        )}
                    </section>
                </main>
            </div>
        </div>
    );
}
