import React from 'react';
import toast from 'react-hot-toast';
import {
    ChevronLeft, ExternalLink, MoreHorizontal, Send, ThumbsUp, MessageCircle,
    Share2, Loader2, BarChart2,
} from 'lucide-react';
import { timeAgo, flattenComments } from './utils';
import { FB_ICON } from './constants';
import type {
    SocialAccount, FbComment, FbPagePost, FbInsightHistory, FbPostDetailResponse,
} from './types';

// ── local helpers ─────────────────────────────────────────────────────────────

const fmtNum = (n?: number) => {
    const value = Number(n || 0);
    return value >= 1000 ? (value / 1000).toFixed(1) + 'k' : value.toString();
};

const fmtDuration = (seconds?: number) => {
    const total = Math.max(0, Math.round(Number(seconds || 0)));
    if (!total) return '0s';
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h) return `${h}h ${m}m`;
    if (m) return `${m}m ${s}s`;
    return `${s}s`;
};

const fmtMoney = (value?: number) => Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 });

// ── types ─────────────────────────────────────────────────────────────────────

interface PostDetailPanelProps {
    detailPost: FbPagePost;
    detailPage: FbPostDetailResponse['page'] | null;
    detailFromCache: boolean;
    detailCacheError: string | null;
    detailLoading: boolean;
    detailNewComment: string;
    setDetailNewComment: React.Dispatch<React.SetStateAction<string>>;
    detailCommenting: boolean;
    detailLiking: boolean;
    insightHistory: FbInsightHistory[];
    insightHistoryLoading: boolean;
    comments: FbComment[];
    commentsLoading: boolean;
    replyingTo: string | null;
    setReplyingTo: React.Dispatch<React.SetStateAction<string | null>>;
    replyText: string;
    setReplyText: React.Dispatch<React.SetStateAction<string>>;
    sendingReply: boolean;
    fbAccounts: SocialAccount[];
    closePostDetail: () => void;
    commentOnDetailPost: () => Promise<void>;
    likeDetailPost: () => Promise<void>;
    replyComment: (id: string) => Promise<void>;
    hideComment: (id: string, hide: boolean) => Promise<void>;
    deleteComment: (id: string) => Promise<void>;
}

// ── component ─────────────────────────────────────────────────────────────────

export function PostDetailPanel({
    detailPost, detailPage, detailFromCache, detailCacheError, detailLoading,
    detailNewComment, setDetailNewComment, detailCommenting, detailLiking,
    insightHistory, insightHistoryLoading,
    comments, commentsLoading, replyingTo, setReplyingTo, replyText, setReplyText, sendingReply,
    fbAccounts, closePostDetail, commentOnDetailPost, likeDetailPost, replyComment,
    hideComment, deleteComment,
}: PostDetailPanelProps) {
    const pageName = detailPage?.accountName || detailPost._pageName || 'Facebook Page';
    const pageAvatar = detailPage?.avatarUrl || fbAccounts.find(a => a.accountIdentifier === detailPost._pageAccountIdentifier)?.avatarUrl;
    const text = detailPost.message || detailPost.story || 'Bài viết không có nội dung';
    const views = detailPost.views ?? detailPost.videoViews ?? 0;
    const reactions = detailPost.reactions ?? detailPost.likeCount ?? 0;
    const engagements = (detailPost.engagements || 0) > 0
        ? detailPost.engagements!
        : reactions + (detailPost.commentCount ?? 0) + (detailPost.shareCount ?? 0);

    const detailInsight = (value?: number, empty = '0') => {
        if (!detailPost.hasInsightsData) return empty;
        return fmtNum(value ?? 0);
    };

    const detailMetric = (label: string, value: string | number, hint?: string) => (
        <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-900 leading-tight min-h-[32px]">
                <span>{label}</span>
                {hint && <span title={hint} className="w-3.5 h-3.5 rounded-full bg-slate-700 text-white text-[9px] flex items-center justify-center">i</span>}
            </div>
            <div className="mt-4 text-3xl font-light tabular-nums text-gray-900">{value}</div>
        </div>
    );

    const renderDetailComment = (comment: FbComment, depth = 0): React.ReactNode => {
        const avatarSrc = comment.fromPicture || null;
        const authorFromApi = comment.fromName?.trim() || comment.fromId?.trim() || '';
        return (
            <div key={comment.id} className={`${depth ? 'ml-10 mt-3' : 'mt-4'}`}>
                <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-xs font-bold text-gray-600 overflow-hidden shrink-0 relative">
                        {avatarSrc && (
                            <img src={avatarSrc} alt="" className="absolute inset-0 w-full h-full object-cover" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = 'none'; }} />
                        )}
                        <span className="relative z-0">{authorFromApi.slice(0, 1).toUpperCase() || '?'}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className={`inline-block max-w-full px-3 py-2 rounded-2xl ${comment.isHidden ? 'bg-amber-50 border border-amber-100' : 'bg-gray-100'}`}>
                            <p className="text-xs font-semibold text-gray-900">
                                {authorFromApi || 'Người dùng Facebook'}
                                {!comment.fromName && comment.fromId && <span className="ml-1 text-[10px] text-gray-400 font-normal">(ID từ API)</span>}
                            </p>
                            <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{comment.message || '(Không có nội dung)'}</p>
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                            <span>{timeAgo(comment.createdTime)}</span>
                            <button onClick={() => { setReplyingTo(replyingTo === comment.id ? null : comment.id); setReplyText(''); }} className="font-semibold hover:text-blue-600">Trả lời</button>
                            <button onClick={() => hideComment(comment.id, !comment.isHidden)} className="font-semibold hover:text-blue-600">{comment.isHidden ? 'Hiện' : 'Ẩn'}</button>
                            <button onClick={() => deleteComment(comment.id)} className="font-semibold text-red-500 hover:text-red-600">Xóa</button>
                            {(comment.likeCount ?? 0) > 0 && <span>{fmtNum(comment.likeCount)} lượt thích</span>}
                        </div>
                        {replyingTo === comment.id && (
                            <div className="mt-2 flex items-center gap-2">
                                <input value={replyText} onChange={e => setReplyText(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); replyComment(comment.id); } }}
                                    placeholder="Viết phản hồi..."
                                    className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-full focus:outline-none focus:ring-1 focus:ring-blue-500" />
                                <button onClick={() => replyComment(comment.id)} disabled={sendingReply || !replyText.trim()}
                                    className="p-2 rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
                                    {sendingReply ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                </button>
                            </div>
                        )}
                        {comment.replies?.map(reply => renderDetailComment(reply, depth + 1))}
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="flex-1 overflow-auto bg-gradient-to-br from-[#f8f3f7] via-[#eef4ff] to-[#eaf8f6]">
            <div className="max-w-[1220px] mx-auto p-4 lg:p-6">
                {detailFromCache && (
                    <div className="mb-4 flex items-start gap-2 px-4 py-3 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
                        <span className="shrink-0 mt-0.5">⚠️</span>
                        <div>
                            <span className="font-semibold">Dữ liệu đã lưu (cache)</span> — Facebook API tạm thời không phản hồi.
                            {detailCacheError && <span className="text-amber-700 ml-1">({detailCacheError})</span>}
                        </div>
                    </div>
                )}

                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                    <div className="flex items-center gap-2 lg:gap-3 min-w-0 flex-1">
                        <button onClick={closePostDetail} className="p-2 rounded-full hover:bg-white/70 text-gray-700 shrink-0" title="Quay lại danh sách">
                            <ChevronLeft className="w-5 h-5" />
                        </button>
                        {pageAvatar ? (
                            <img src={pageAvatar} alt="" className="w-10 h-10 lg:w-12 lg:h-12 rounded-md object-cover bg-white border border-gray-200 shrink-0" />
                        ) : (
                            <div className="w-10 h-10 lg:w-12 lg:h-12 rounded-md bg-white border border-gray-200 flex items-center justify-center shrink-0">{FB_ICON}</div>
                        )}
                        <div className="min-w-0">
                            <h2 className="font-bold text-gray-950 truncate text-sm lg:text-base">{text}</h2>
                            <p className="text-xs text-gray-700 flex items-center gap-1 flex-wrap">
                                {FB_ICON}<span>Bài viết</span><span>·</span>
                                <span>{new Date(detailPost.createdTime).toLocaleString('vi-VN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {detailPost.permalink && (
                            <button
                                onClick={() => { navigator.clipboard.writeText(detailPost.permalink!); toast.success('Đã sao chép link bài viết!'); }}
                                className="p-2 border border-gray-300 bg-white rounded-md hover:bg-gray-50 text-gray-500" title="Sao chép liên kết">
                                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                </svg>
                            </button>
                        )}
                        <button className="p-2 border border-gray-300 bg-white rounded-md hover:bg-gray-50" title="Thêm">
                            <MoreHorizontal className="w-5 h-5" />
                        </button>
                        <a href={`https://www.facebook.com/ads/create?post_id=${detailPost.id}`} target="_blank" rel="noreferrer"
                            className="px-3 lg:px-4 py-2 rounded-md bg-blue-600 text-white text-xs lg:text-sm font-semibold hover:bg-blue-700 whitespace-nowrap">
                            Quảng bá
                        </a>
                    </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_420px] gap-4">
                    {/* Main content */}
                    <div className="space-y-4">
                        {/* Overview */}
                        <section className="bg-white rounded-md border border-gray-100 shadow-sm p-4">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-base font-bold text-gray-950">Tổng quan</h3>
                                {detailLoading && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-5 gap-5">
                                {detailMetric('Lượt xem', detailInsight(views), 'Dữ liệu insights từ Meta')}
                                {detailMetric('Người xem', detailInsight(detailPost.viewers), 'Người xem duy nhất')}
                                {detailMetric('Lượt tương tác', fmtNum(engagements), 'Cảm xúc, bình luận, chia sẻ và các tương tác khác')}
                                {detailMetric('Lượt click vào liên kết', detailPost.hasInsightsData ? fmtNum(detailPost.linkClicks) : '--', 'Cần quyền read_insights')}
                                {detailMetric('Lượt theo dõi', detailInsight(detailPost.follows), 'Lượt theo dõi phát sinh từ bài viết')}
                            </div>
                        </section>

                        {/* Trend chart */}
                        <section className="bg-white rounded-md border border-gray-100 shadow-sm p-4">
                            <div className="flex items-center justify-between mb-1">
                                <h3 className="text-sm font-bold text-gray-950 flex items-center gap-1">
                                    Xu hướng theo ngày <span className="w-3.5 h-3.5 rounded-full bg-slate-700 text-white text-[9px] flex items-center justify-center">i</span>
                                </h3>
                                {insightHistoryLoading && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
                            </div>
                            <div className="min-h-[220px]">
                                {insightHistoryLoading ? (
                                    <div className="h-[220px] flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-300" /></div>
                                ) : insightHistory.length === 0 ? (
                                    <div className="h-[220px] flex flex-col items-center justify-center text-center">
                                        <BarChart2 className="w-14 h-14 text-blue-100 mb-3" />
                                        <p className="text-sm text-gray-500">Chưa có dữ liệu lịch sử. Dữ liệu sẽ được lưu khi tải chi tiết bài viết mỗi ngày.</p>
                                    </div>
                                ) : (() => {
                                    const maxReach = Math.max(...insightHistory.map(h => h.reach), 1);
                                    const maxEng = Math.max(...insightHistory.map(h => h.engagements), 1);
                                    const maxVal = Math.max(maxReach, maxEng);
                                    return (
                                        <div className="mt-3">
                                            <div className="flex gap-4 text-xs text-gray-500 mb-2">
                                                <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-blue-500 inline-block" />Tiếp cận</span>
                                                <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm bg-emerald-500 inline-block" />Tương tác</span>
                                            </div>
                                            <div className="overflow-x-auto">
                                                <div className="flex items-end gap-1 h-[160px]" style={{ minWidth: `${insightHistory.length * 32}px` }}>
                                                    {insightHistory.map((h, i) => (
                                                        <div key={i} className="flex flex-col items-center gap-0.5 flex-1 min-w-[28px] group relative">
                                                            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity z-10 bg-gray-900 text-white text-[10px] rounded px-2 py-1 whitespace-nowrap pointer-events-none shadow-lg">
                                                                {new Date(h.date).toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric' })}<br />
                                                                Tiếp cận: {fmtNum(h.reach)}<br />
                                                                Tương tác: {fmtNum(h.engagements)}
                                                            </div>
                                                            <div className="w-full flex items-end gap-0.5 h-[140px]">
                                                                <div className="flex-1 bg-blue-500 rounded-t transition-all" style={{ height: `${Math.max(4, (h.reach / maxVal) * 140)}px` }} />
                                                                <div className="flex-1 bg-emerald-500 rounded-t transition-all" style={{ height: `${Math.max(4, (h.engagements / maxVal) * 140)}px` }} />
                                                            </div>
                                                            <span className="text-[9px] text-gray-400 truncate w-full text-center">{new Date(h.date).toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric' })}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                            <p className="mt-2 text-xs text-gray-400 text-right">{insightHistory.length} ngày ghi nhận</p>
                                        </div>
                                    );
                                })()}
                            </div>
                        </section>

                        {/* Engagement */}
                        <section className="bg-white rounded-md border border-gray-100 shadow-sm p-4">
                            <h3 className="text-sm font-bold text-gray-950 flex items-center gap-1">Lượt tương tác <span className="w-3.5 h-3.5 rounded-full bg-slate-700 text-white text-[9px] flex items-center justify-center">i</span></h3>
                            <div className="mt-2 text-3xl font-light tabular-nums">{fmtNum(engagements)}</div>
                            <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-5">
                                {detailMetric('Lượt thích và cảm xúc', fmtNum(reactions))}
                                {detailMetric('Bình luận', fmtNum(detailPost.commentCount ?? 0))}
                                {detailMetric('Lượt chia sẻ', fmtNum(detailPost.shareCount ?? 0))}
                                {detailMetric('Lượt lưu', detailInsight(detailPost.saves))}
                            </div>
                        </section>

                        {/* Link clicks */}
                        <section className="bg-white rounded-md border border-gray-100 shadow-sm p-4">
                            <h3 className="text-sm font-bold text-gray-950 flex items-center gap-1">Lượt click vào liên kết <span className="w-3.5 h-3.5 rounded-full bg-slate-700 text-white text-[9px] flex items-center justify-center">i</span></h3>
                            <div className="mt-4 text-3xl font-light tabular-nums">{detailPost.hasInsightsData ? fmtNum(detailPost.linkClicks) : '--'}</div>
                        </section>

                        {/* Comments */}
                        <section className="bg-white rounded-md border border-gray-100 shadow-sm p-4">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-base font-bold text-gray-950">Bình luận</h3>
                                <span className="text-sm text-gray-500">{fmtNum(flattenComments(comments).length)} mục đã tải</span>
                            </div>
                            <div className="flex items-center gap-2">
                                {pageAvatar ? <img src={pageAvatar} alt="" className="w-9 h-9 rounded-full object-cover" /> : <div className="w-9 h-9 rounded-full bg-gray-200" />}
                                <input value={detailNewComment} onChange={e => setDetailNewComment(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commentOnDetailPost(); } }}
                                    placeholder={`Bình luận dưới tên ${pageName}...`}
                                    className="flex-1 px-4 py-2.5 text-sm border border-gray-300 rounded-full focus:outline-none focus:ring-1 focus:ring-blue-500" />
                                <button onClick={commentOnDetailPost} disabled={detailCommenting || !detailNewComment.trim()}
                                    className="p-2.5 rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
                                    {detailCommenting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                </button>
                            </div>
                            {commentsLoading || detailLoading ? (
                                <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
                            ) : comments.length === 0 ? (
                                <div className="py-10 text-center text-sm text-gray-500">Chưa có bình luận nào hoặc API chưa trả dữ liệu.</div>
                            ) : (
                                <div className="mt-2">{comments.map(c => renderDetailComment(c))}</div>
                            )}
                        </section>
                    </div>

                    {/* Sidebar */}
                    <aside className="bg-white rounded-md border border-gray-100 shadow-sm p-4 h-fit xl:sticky xl:top-4">
                        {/* Page summary */}
                        <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg mb-4 border border-gray-100">
                            {pageAvatar
                                ? <img src={pageAvatar} alt="" className="w-10 h-10 rounded-full object-cover border border-gray-200" />
                                : <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">{FB_ICON}</div>}
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-gray-900 truncate">{pageName}</p>
                                <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">{FB_ICON} Facebook Page</p>
                            </div>
                            {detailPost.permalink && (
                                <button
                                    onClick={() => { navigator.clipboard.writeText(detailPost.permalink!); toast.success('Đã sao chép liên kết!'); }}
                                    className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                                    title="Sao chép permalink">
                                    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
                                    </svg>
                                </button>
                            )}
                        </div>

                        {/* Feed preview */}
                        <h3 className="text-base font-bold text-gray-950 mb-3">Xem trước bảng feed</h3>
                        <div className="bg-gray-100 p-3 rounded-md">
                            <article className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                                <div className="p-3 flex items-start gap-2">
                                    {pageAvatar ? <img src={pageAvatar} alt="" className="w-10 h-10 rounded-full object-cover" /> : <div className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center">{FB_ICON}</div>}
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-bold text-gray-950 truncate">{pageName}</p>
                                        <p className="text-xs text-gray-500">{timeAgo(detailPost.createdTime)} · Công khai</p>
                                    </div>
                                    <MoreHorizontal className="w-4 h-4 text-gray-500" />
                                </div>
                                <p className="px-3 pb-3 text-sm text-gray-900 whitespace-pre-wrap break-words">{text}</p>
                                {detailPost.fullPicture && <img src={detailPost.fullPicture} alt="" className="w-full max-h-[420px] object-contain bg-white border-y border-gray-100" />}
                                <div className="p-3 border-b border-gray-100">
                                    <a href={`https://www.facebook.com/ads/create?post_id=${detailPost.id}`} target="_blank" rel="noreferrer"
                                        className="inline-flex px-4 py-2 rounded-md bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">
                                        Quảng bá
                                    </a>
                                </div>
                                <div className="grid grid-cols-3 border-b border-gray-100 text-sm text-gray-600">
                                    <button onClick={likeDetailPost} disabled={detailLiking} className="py-3 flex items-center justify-center gap-2 hover:bg-gray-50 disabled:opacity-50">
                                        {detailLiking ? <Loader2 className="w-4 h-4 animate-spin" /> : <ThumbsUp className="w-4 h-4" />}Thích
                                    </button>
                                    <button onClick={() => document.getElementById('detail-comment-input')?.focus()} className="py-3 flex items-center justify-center gap-2 hover:bg-gray-50">
                                        <MessageCircle className="w-4 h-4" />Bình luận
                                    </button>
                                    <a href={detailPost.permalink || '#'} target="_blank" rel="noreferrer" className="py-3 flex items-center justify-center gap-2 hover:bg-gray-50">
                                        <Share2 className="w-4 h-4" />Chia sẻ
                                    </a>
                                </div>
                                <div className="p-3 flex items-center gap-2">
                                    {pageAvatar ? <img src={pageAvatar} alt="" className="w-8 h-8 rounded-full object-cover" /> : <div className="w-8 h-8 rounded-full bg-gray-200" />}
                                    <input id="detail-comment-input" value={detailNewComment} onChange={e => setDetailNewComment(e.target.value)}
                                        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commentOnDetailPost(); } }}
                                        placeholder={`Bình luận dưới tên ${pageName}...`}
                                        className="flex-1 min-w-0 px-3 py-2 text-sm bg-gray-100 rounded-full focus:outline-none focus:ring-1 focus:ring-blue-500" />
                                </div>
                            </article>
                        </div>
                        {detailPost.permalink && (
                            <a href={detailPost.permalink} target="_blank" rel="noreferrer"
                                className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2 border border-gray-300 rounded-md text-sm font-semibold text-gray-700 hover:bg-gray-50">
                                <ExternalLink className="w-4 h-4" /> Xem bài viết trên Facebook
                            </a>
                        )}
                    </aside>
                </div>
            </div>
        </div>
    );
}

// re-export for usage clarity
export { fmtNum, fmtDuration, fmtMoney };
