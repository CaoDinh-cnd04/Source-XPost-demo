import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/axios';
import toast from 'react-hot-toast';

interface CalendarPost {
    id: string;
    title?: string;
    content: string;
    displayStartUtc?: string;
    status: number;
    platforms: number[];
    featuredImageUrl?: string;
}

const STATUS_COLOR: Record<number, string> = {
    0: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    1: 'bg-blue-100 text-blue-800 border-blue-200',
    2: 'bg-green-100 text-green-800 border-green-200',
    3: 'bg-gray-100 text-gray-600 border-gray-200',
    4: 'bg-red-100 text-red-800 border-red-200',
};

const STATUS_LABEL: Record<number, string> = {
    0: 'Nháp', 1: 'Chờ duyệt', 2: 'Đã xuất bản', 3: 'Ẩn', 4: 'Lỗi',
};

const PLATFORM_COLOR: Record<number, string> = {
    1: 'bg-blue-600', 2: 'bg-pink-500', 3: 'bg-sky-400',
    4: 'bg-red-500', 8: 'bg-blue-400',
};
const PLATFORM_LABEL: Record<number, string> = {
    1: 'FB', 2: 'IG', 3: 'TW', 4: 'YT', 8: 'TG',
};

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const MONTHS = ['Tháng 1','Tháng 2','Tháng 3','Tháng 4','Tháng 5','Tháng 6',
                 'Tháng 7','Tháng 8','Tháng 9','Tháng 10','Tháng 11','Tháng 12'];

export default function Calendar() {
    const navigate = useNavigate();
    const today = new Date();
    const [currentYear, setCurrentYear] = useState(today.getFullYear());
    const [currentMonth, setCurrentMonth] = useState(today.getMonth());
    const [posts, setPosts] = useState<CalendarPost[]>([]);
    const [loading, setLoading] = useState(false);
    const [selectedDay, setSelectedDay] = useState<number | null>(null);
    const [view, setView] = useState<'month' | 'week'>('month');

    const fetchPosts = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api.get('/posts', {
                params: { pageIndex: 1, pageSize: 200, year: currentYear, month: currentMonth + 1 },
            });
            const items: CalendarPost[] = (res.data.items || []).map((p: CalendarPost & { targets?: { platform: number }[] }) => ({
                ...p,
                platforms: (p as { targets?: { platform: number }[] }).targets?.map((t: { platform: number }) => t.platform) ?? [],
            }));
            setPosts(items);
        } catch {
            toast.error('Không thể tải bài đăng.');
        } finally {
            setLoading(false);
        }
    }, [currentYear, currentMonth]);

    useEffect(() => { fetchPosts(); }, [fetchPosts]);

    const prevMonth = () => {
        if (currentMonth === 0) { setCurrentYear(y => y - 1); setCurrentMonth(11); }
        else setCurrentMonth(m => m - 1);
        setSelectedDay(null);
    };
    const nextMonth = () => {
        if (currentMonth === 11) { setCurrentYear(y => y + 1); setCurrentMonth(0); }
        else setCurrentMonth(m => m + 1);
        setSelectedDay(null);
    };

    const firstDay = new Date(currentYear, currentMonth, 1).getDay();
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    const getPostsForDay = (day: number) =>
        posts.filter(p => {
            if (!p.displayStartUtc) return false;
            const d = new Date(p.displayStartUtc);
            return d.getFullYear() === currentYear && d.getMonth() === currentMonth && d.getDate() === day;
        });

    const isToday = (day: number) =>
        day === today.getDate() && currentMonth === today.getMonth() && currentYear === today.getFullYear();

    const selectedDayPosts = selectedDay ? getPostsForDay(selectedDay) : [];

    const calendarCells = [];
    for (let i = 0; i < firstDay; i++) calendarCells.push(null);
    for (let d = 1; d <= daysInMonth; d++) calendarCells.push(d);

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-4">
                <div>
                    <h2 className="text-2xl font-bold text-gray-900">Content Calendar</h2>
                    <p className="text-sm text-gray-500 mt-1">Lịch đăng bài theo tháng</p>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex bg-gray-100 rounded-lg p-1">
                        <button onClick={() => setView('month')}
                            className={`px-3 py-1.5 text-sm rounded-md transition-all ${view === 'month' ? 'bg-white shadow text-gray-900 font-medium' : 'text-gray-500'}`}>
                            Tháng
                        </button>
                        <button onClick={() => setView('week')}
                            className={`px-3 py-1.5 text-sm rounded-md transition-all ${view === 'week' ? 'bg-white shadow text-gray-900 font-medium' : 'text-gray-500'}`}>
                            Tuần
                        </button>
                    </div>
                    <button onClick={() => navigate('/posts/create')}
                        className="flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-black transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
                        Tạo bài mới
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                {/* Calendar */}
                <div className="lg:col-span-3 bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                    {/* Month navigation */}
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                        <button onClick={prevMonth} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                        </button>
                        <div className="text-center">
                            <h3 className="text-lg font-bold text-gray-900">{MONTHS[currentMonth]} {currentYear}</h3>
                            <p className="text-xs text-gray-400">{posts.length} bài đăng trong tháng</p>
                        </div>
                        <button onClick={nextMonth} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                        </button>
                    </div>

                    {/* Weekday headers */}
                    <div className="grid grid-cols-7 border-b border-gray-100">
                        {WEEKDAYS.map(d => (
                            <div key={d} className="py-3 text-center text-xs font-semibold text-gray-400 uppercase tracking-wide">
                                {d}
                            </div>
                        ))}
                    </div>

                    {/* Calendar grid */}
                    {loading ? (
                        <div className="flex items-center justify-center h-64">
                            <div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-500 border-t-transparent" />
                        </div>
                    ) : (
                        <div className="grid grid-cols-7">
                            {calendarCells.map((day, idx) => {
                                if (!day) return <div key={`empty-${idx}`} className="min-h-[100px] border-b border-r border-gray-50 bg-gray-50/30" />;
                                const dayPosts = getPostsForDay(day);
                                const isTodayDay = isToday(day);
                                const isSelected = selectedDay === day;
                                return (
                                    <div
                                        key={day}
                                        onClick={() => setSelectedDay(isSelected ? null : day)}
                                        className={`min-h-[100px] border-b border-r border-gray-100 p-1.5 cursor-pointer transition-colors
                                            ${isTodayDay ? 'bg-blue-50/60' : 'hover:bg-gray-50'}
                                            ${isSelected ? 'ring-2 ring-inset ring-blue-400 bg-blue-50' : ''}`}
                                    >
                                        <div className={`w-7 h-7 flex items-center justify-center rounded-full text-sm font-medium mb-1
                                            ${isTodayDay ? 'bg-blue-600 text-white' : 'text-gray-700'}`}>
                                            {day}
                                        </div>
                                        <div className="space-y-0.5">
                                            {dayPosts.slice(0, 3).map(p => (
                                                <div
                                                    key={p.id}
                                                    onClick={e => { e.stopPropagation(); navigate(`/posts/edit/${p.id}`); }}
                                                    className={`text-[10px] px-1.5 py-0.5 rounded border truncate cursor-pointer hover:opacity-80 transition-opacity ${STATUS_COLOR[p.status]}`}
                                                    title={p.content}
                                                >
                                                    {p.content.substring(0, 20)}...
                                                </div>
                                            ))}
                                            {dayPosts.length > 3 && (
                                                <div className="text-[10px] text-gray-400 pl-1">+{dayPosts.length - 3} bài</div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Right panel */}
                <div className="space-y-4">
                    {/* Legend */}
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
                        <h4 className="text-sm font-semibold text-gray-900 mb-3">Trạng thái</h4>
                        <div className="space-y-2">
                            {Object.entries(STATUS_LABEL).map(([k, v]) => (
                                <div key={k} className="flex items-center gap-2">
                                    <span className={`px-2 py-0.5 text-[10px] rounded border ${STATUS_COLOR[Number(k)]}`}>{v}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Stats */}
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
                        <h4 className="text-sm font-semibold text-gray-900 mb-3">Tháng này</h4>
                        <div className="space-y-2">
                            {Object.entries(STATUS_LABEL).map(([k, v]) => {
                                const count = posts.filter(p => p.status === Number(k)).length;
                                if (!count) return null;
                                return (
                                    <div key={k} className="flex items-center justify-between text-sm">
                                        <span className="text-gray-600">{v}</span>
                                        <span className="font-semibold text-gray-900">{count}</span>
                                    </div>
                                );
                            })}
                            <div className="border-t border-gray-100 pt-2 flex items-center justify-between text-sm font-semibold">
                                <span>Tổng</span>
                                <span>{posts.length}</span>
                            </div>
                        </div>
                    </div>

                    {/* Selected day posts */}
                    {selectedDay && (
                        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
                            <h4 className="text-sm font-semibold text-gray-900 mb-3">
                                Ngày {selectedDay}/{currentMonth + 1}
                                <span className="ml-2 text-xs font-normal text-gray-400">({selectedDayPosts.length} bài)</span>
                            </h4>
                            {selectedDayPosts.length === 0 ? (
                                <div className="text-center py-4">
                                    <p className="text-sm text-gray-400">Không có bài đăng</p>
                                    <button onClick={() => navigate('/posts/create')}
                                        className="mt-2 text-xs text-blue-600 hover:underline">
                                        + Tạo bài mới
                                    </button>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {selectedDayPosts.map(p => (
                                        <div key={p.id}
                                            onClick={() => navigate(`/posts/edit/${p.id}`)}
                                            className="p-3 bg-gray-50 rounded-xl border border-gray-100 hover:border-gray-200 hover:bg-white transition-all cursor-pointer">
                                            <div className="flex items-start justify-between gap-2 mb-1.5">
                                                <p className="text-xs text-gray-800 line-clamp-2 flex-1">{p.content}</p>
                                                <span className={`px-1.5 py-0.5 text-[10px] rounded border shrink-0 ${STATUS_COLOR[p.status]}`}>
                                                    {STATUS_LABEL[p.status]}
                                                </span>
                                            </div>
                                            {p.platforms.length > 0 && (
                                                <div className="flex gap-1">
                                                    {p.platforms.map(pl => (
                                                        <span key={pl} className={`text-[9px] text-white px-1.5 py-0.5 rounded ${PLATFORM_COLOR[pl] || 'bg-gray-400'}`}>
                                                            {PLATFORM_LABEL[pl] || pl}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                            {p.displayStartUtc && (
                                                <p className="text-[10px] text-gray-400 mt-1">
                                                    {new Date(p.displayStartUtc).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
