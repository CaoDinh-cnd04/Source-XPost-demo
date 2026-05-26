import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/axios';
import toast from 'react-hot-toast';
import { TrendingUp, TrendingDown, FileText, CheckCircle2, Clock, AlertCircle, Plus, Calendar, BarChart2, RefreshCw } from 'lucide-react';

interface PostStats {
    totalAll: number;
    totalToday: number;
    totalThisWeek: number;
    totalThisMonth: number;
    today: { published: number; draft: number; scheduled: number; failed: number };
    thisWeek: { published: number; draft: number; scheduled: number; failed: number };
    thisMonth: { published: number; draft: number; scheduled: number; failed: number };
}

interface Post {
    id: string;
    content: string;
    title?: string;
    displayStartUtc?: string;
    status: number;
    createdAtUtc: string;
    featuredImageUrl?: string;
    targets?: { platform: number; status: number }[];
}

const STATUS_BADGE: Record<number, { label: string; cls: string }> = {
    0: { label: 'Nháp', cls: 'bg-yellow-100 text-yellow-800' },
    1: { label: 'Chờ duyệt', cls: 'bg-blue-100 text-blue-800' },
    2: { label: 'Đã xuất bản', cls: 'bg-green-100 text-green-800' },
    3: { label: 'Ẩn', cls: 'bg-gray-100 text-gray-600' },
    4: { label: 'Lỗi', cls: 'bg-red-100 text-red-800' },
};

const PLATFORM_COLOR: Record<number, string> = { 1: '#1877F2', 2: '#E1306C', 3: '#1DA1F2', 8: '#229ED9' };
const PLATFORM_LABEL: Record<number, string> = { 1: 'Facebook', 2: 'Instagram', 3: 'Twitter', 8: 'Telegram' };

function MiniBar({ value, max, color }: { value: number; max: number; color: string }) {
    const pct = max > 0 ? Math.round((value / max) * 100) : 0;
    return (
        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: color }} />
        </div>
    );
}

function StatCard({ title, value, prev, icon, color, sub }: {
    title: string; value: number; prev?: number; icon: React.ReactNode; color: string; sub?: string;
}) {
    const diff = prev !== undefined ? value - prev : null;
    const pct = prev !== undefined && prev > 0 ? Math.round(((value - prev) / prev) * 100) : null;
    return (
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm">
            <div className="flex items-start justify-between mb-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center`} style={{ backgroundColor: `${color}15` }}>
                    <div style={{ color }}>{icon}</div>
                </div>
                {pct !== null && (
                    <span className={`flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full ${pct >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                        {pct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {Math.abs(pct)}%
                    </span>
                )}
            </div>
            <p className="text-2xl font-bold text-gray-900">{value}</p>
            <p className="text-sm text-gray-500 mt-0.5">{title}</p>
            {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
            {diff !== null && diff !== 0 && (
                <p className="text-xs mt-1" style={{ color: diff > 0 ? '#16a34a' : '#dc2626' }}>
                    {diff > 0 ? '+' : ''}{diff} so với kỳ trước
                </p>
            )}
        </div>
    );
}

function ActivityRow({ post, onClick }: { post: Post; onClick: () => void }) {
    const badge = STATUS_BADGE[post.status] ?? STATUS_BADGE[0];
    const platforms = post.targets?.map(t => t.platform) ?? [];
    return (
        <div onClick={onClick} className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-xl cursor-pointer transition-colors group">
            <div className="w-9 h-9 rounded-lg overflow-hidden bg-gray-100 shrink-0 flex items-center justify-center">
                {post.featuredImageUrl
                    ? <img src={post.featuredImageUrl} alt="" className="w-full h-full object-cover" />
                    : <FileText className="w-4 h-4 text-gray-400" />}
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-800 truncate group-hover:text-gray-900">{post.content}</p>
                <div className="flex items-center gap-2 mt-0.5">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${badge.cls}`}>{badge.label}</span>
                    {platforms.slice(0, 3).map(pl => (
                        <span key={pl} className="text-[10px] font-medium" style={{ color: PLATFORM_COLOR[pl] || '#6b7280' }}>
                            {PLATFORM_LABEL[pl] || `P${pl}`}
                        </span>
                    ))}
                </div>
            </div>
            <div className="text-right shrink-0">
                <p className="text-xs text-gray-400">
                    {post.displayStartUtc
                        ? new Date(post.displayStartUtc).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })
                        : '—'}
                </p>
            </div>
        </div>
    );
}

export default function Dashboard() {
    const navigate = useNavigate();
    const [stats, setStats] = useState<PostStats | null>(null);
    const [posts, setPosts] = useState<Post[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const fetchData = async (silent = false) => {
        if (!silent) setLoading(true);
        else setRefreshing(true);
        try {
            const [statsRes, postsRes] = await Promise.all([
                api.get('/posts/stats'),
                api.get('/posts', { params: { pageIndex: 1, pageSize: 10 } }),
            ]);
            setStats(statsRes.data);
            setPosts(postsRes.data.items || []);
        } catch {
            toast.error('Không thể tải dữ liệu.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => { fetchData(); }, []);

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent" />
            </div>
        );
    }

    const publishedThisMonth = stats?.thisMonth.published ?? 0;
    const draftCount = posts.filter(p => p.status === 0).length;
    const scheduledCount = posts.filter(p => p.status === 1 || (p.displayStartUtc && new Date(p.displayStartUtc) > new Date())).length;
    const failedCount = posts.filter(p => p.status === 4).length;

    const platformCounts = posts.reduce<Record<number, number>>((acc, p) => {
        (p.targets || []).forEach(t => { acc[t.platform] = (acc[t.platform] || 0) + 1; });
        return acc;
    }, {});
    const maxPlatformCount = Math.max(...Object.values(platformCounts), 1);

    return (
        <div className="space-y-6 w-full">
            {/* Page header */}
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-2xl font-bold text-gray-900">Dashboard</h2>
                    <p className="text-sm text-gray-400 mt-0.5">Tổng quan hoạt động đăng bài</p>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={() => fetchData(true)} disabled={refreshing}
                        className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">
                        <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                    </button>
                    <button onClick={() => navigate('/calendar')}
                        className="flex items-center gap-2 px-3 py-2 text-sm text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors">
                        <Calendar className="w-4 h-4" /> Lịch
                    </button>
                    <button onClick={() => navigate('/posts/create')}
                        className="flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-black transition-colors">
                        <Plus className="w-4 h-4" /> Tạo bài mới
                    </button>
                </div>
            </div>

            {/* Hero banner */}
            <div className="bg-gradient-to-br from-gray-900 to-gray-800 rounded-2xl p-6 text-white relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500 opacity-10 blur-3xl rounded-full -mr-20 -mt-20" />
                <div className="absolute bottom-0 left-0 w-48 h-48 bg-purple-500 opacity-10 blur-3xl rounded-full -ml-16 -mb-16" />
                <div className="relative z-10 flex items-center justify-between">
                    <div>
                        <p className="text-gray-400 text-xs font-medium uppercase tracking-wider mb-1">Tổng tất cả bài đăng</p>
                        <p className="text-5xl font-bold">{stats?.totalAll ?? 0}</p>
                        <div className="flex items-center gap-4 mt-3 text-sm text-gray-300">
                            <span className="flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4 text-green-400" />
                                {publishedThisMonth} xuất bản tháng này
                            </span>
                            {failedCount > 0 && (
                                <span className="flex items-center gap-1.5 text-red-300">
                                    <AlertCircle className="w-4 h-4" />
                                    {failedCount} lỗi
                                </span>
                            )}
                        </div>
                    </div>
                    <BarChart2 className="w-16 h-16 text-white opacity-10" />
                </div>
            </div>

            {/* Stat cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard title="Hôm nay" value={stats?.totalToday ?? 0}
                    icon={<Clock className="w-5 h-5" />} color="#3b82f6"
                    sub={`${stats?.today.published ?? 0} đã xuất bản`} />
                <StatCard title="Tuần này" value={stats?.totalThisWeek ?? 0}
                    icon={<TrendingUp className="w-5 h-5" />} color="#8b5cf6"
                    sub={`${stats?.thisWeek.published ?? 0} đã xuất bản`} />
                <StatCard title="Tháng này" value={stats?.totalThisMonth ?? 0}
                    icon={<CheckCircle2 className="w-5 h-5" />} color="#10b981"
                    sub={`${stats?.thisMonth.published ?? 0} đã xuất bản`} />
                <StatCard title="Nháp & Chờ" value={draftCount + scheduledCount}
                    icon={<FileText className="w-5 h-5" />} color="#f59e0b"
                    sub={`${scheduledCount} đang chờ lên lịch`} />
            </div>

            {/* Main grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Recent posts */}
                <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm">
                    <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                        <h3 className="font-semibold text-gray-900">Bài đăng gần đây</h3>
                        <button onClick={() => navigate('/posts')} className="text-xs text-blue-600 hover:underline">
                            Xem tất cả →
                        </button>
                    </div>
                    <div className="p-3">
                        {posts.length === 0 ? (
                            <div className="text-center py-12 text-gray-400">
                                <FileText className="w-10 h-10 mx-auto mb-3 opacity-30" />
                                <p className="text-sm">Chưa có bài đăng nào.</p>
                                <button onClick={() => navigate('/posts/create')}
                                    className="mt-2 text-sm text-blue-600 hover:underline">Tạo bài đầu tiên →</button>
                            </div>
                        ) : (
                            <div className="divide-y divide-gray-50">
                                {posts.map(p => (
                                    <ActivityRow key={p.id} post={p} onClick={() => navigate(`/posts/edit/${p.id}`)} />
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right sidebar */}
                <div className="space-y-4">
                    {/* Platform breakdown */}
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                        <h3 className="font-semibold text-gray-900 mb-4">Phân bổ Platform</h3>
                        {Object.keys(platformCounts).length === 0 ? (
                            <p className="text-sm text-gray-400 text-center py-4">Chưa có dữ liệu</p>
                        ) : (
                            <div className="space-y-3">
                                {Object.entries(platformCounts)
                                    .sort(([, a], [, b]) => b - a)
                                    .map(([pl, count]) => (
                                        <div key={pl}>
                                            <div className="flex items-center justify-between mb-1">
                                                <span className="text-sm" style={{ color: PLATFORM_COLOR[Number(pl)] || '#6b7280' }}>
                                                    {PLATFORM_LABEL[Number(pl)] || `Platform ${pl}`}
                                                </span>
                                                <span className="text-sm font-semibold text-gray-900">{count}</span>
                                            </div>
                                            <MiniBar value={count} max={maxPlatformCount} color={PLATFORM_COLOR[Number(pl)] || '#6b7280'} />
                                        </div>
                                    ))}
                            </div>
                        )}
                    </div>

                    {/* Status breakdown */}
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                        <h3 className="font-semibold text-gray-900 mb-4">Trạng thái tháng này</h3>
                        <div className="space-y-2">
                            {[
                                { label: 'Đã xuất bản', value: stats?.thisMonth.published ?? 0, color: '#10b981' },
                                { label: 'Nháp', value: stats?.thisMonth.draft ?? 0, color: '#f59e0b' },
                                { label: 'Lên lịch', value: stats?.thisMonth.scheduled ?? 0, color: '#3b82f6' },
                                { label: 'Lỗi', value: stats?.thisMonth.failed ?? 0, color: '#ef4444' },
                            ].map(item => (
                                <div key={item.label} className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                                        <span className="text-sm text-gray-600">{item.label}</span>
                                    </div>
                                    <span className="text-sm font-semibold text-gray-900">{item.value}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Quick actions */}
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                        <h3 className="font-semibold text-gray-900 mb-4">Thao tác nhanh</h3>
                        <div className="space-y-2">
                            {[
                                { label: 'Tạo bài viết mới', path: '/posts/create', icon: <Plus className="w-4 h-4" />, color: 'text-blue-600' },
                                { label: 'Xem lịch đăng', path: '/calendar', icon: <Calendar className="w-4 h-4" />, color: 'text-purple-600' },
                                { label: 'Quản lý Facebook', path: '/platforms/facebook', icon: <BarChart2 className="w-4 h-4" />, color: 'text-blue-500' },
                                { label: 'Media Library', path: '/media', icon: <FileText className="w-4 h-4" />, color: 'text-green-600' },
                            ].map(action => (
                                <button key={action.path} onClick={() => navigate(action.path)}
                                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-gray-50 text-left transition-colors">
                                    <span className={action.color}>{action.icon}</span>
                                    <span className="text-sm text-gray-700">{action.label}</span>
                                    <svg className="w-3 h-3 text-gray-300 ml-auto" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 18 6-6-6-6"/></svg>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
