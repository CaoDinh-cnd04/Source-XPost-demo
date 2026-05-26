import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
    MessageCircle, Send, RefreshCw, EyeOff, ThumbsUp,
    Search, Loader2, CheckCircle2, XCircle, Users, Globe,
    Trash2, MailOpen,
} from 'lucide-react';
import {
    swrDel, timeAgo, socialFmtNum, hasSensitiveInfo, flattenComments, resolveMediaUrl,
} from './utils';
import { FB_ICON, IG_ICON } from './constants';
import { UnifiedAccountSelector } from './UnifiedAccountSelector';
import type {
    SocialAccount, FbComment, FbConversation, FbMessage, SystemPost,
    FbPagePost, CommentThreadContext, InboxSource,
} from './types';

interface FacebookInboxTabProps {
    fbAccounts: SocialAccount[];
    igAccounts: SocialAccount[];
    allAccounts: SocialAccount[];
    accountById: Map<string, SocialAccount>;
    tokenAlerts: { id: string; accountName: string; platform: number }[];

    conversations: FbConversation[];
    igConversations: FbConversation[];
    allConversations: FbConversation[];
    filteredConvs: FbConversation[];
    convsLoading: boolean;
    igConvsLoading: boolean;
    igInboxError: string | null;
    totalUnread: number;

    selectedConv: FbConversation | null;
    setSelectedConv: React.Dispatch<React.SetStateAction<FbConversation | null>>;
    messages: FbMessage[];
    msgsLoading: boolean;
    msgText: string;
    setMsgText: React.Dispatch<React.SetStateAction<string>>;
    sendingMsg: boolean;
    messagesEndRef: React.RefObject<HTMLDivElement | null>;
    conversationActionLoading: string | null;

    convSearch: string;
    setConvSearch: React.Dispatch<React.SetStateAction<string>>;
    inboxFilter: 'all' | 'unread' | 'priority';
    setInboxFilter: React.Dispatch<React.SetStateAction<'all' | 'unread' | 'priority'>>;
    inboxSource: InboxSource;
    setInboxSource: React.Dispatch<React.SetStateAction<InboxSource>>;
    selectedInboxAccount: string | null;
    setSelectedInboxAccount: React.Dispatch<React.SetStateAction<string | null>>;
    selectedInboxAccounts?: string[];
    setSelectedInboxAccounts?: React.Dispatch<React.SetStateAction<string[]>>;

    fbPagePosts: FbPagePost[];
    fbPostsLoading: boolean;

    selectedPost: CommentThreadContext | null;
    setSelectedPost: React.Dispatch<React.SetStateAction<CommentThreadContext | null>>;
    comments: FbComment[];
    setComments: React.Dispatch<React.SetStateAction<FbComment[]>>;
    commentsLoading: boolean;
    replyingTo: string | null;
    setReplyingTo: React.Dispatch<React.SetStateAction<string | null>>;
    replyText: string;
    setReplyText: React.Dispatch<React.SetStateAction<string>>;
    sendingReply: boolean;

    loadInbox: () => Promise<void>;
    loadIgInbox: () => Promise<void>;
    loadMessages: (conv: FbConversation) => Promise<void>;
    sendMessage: () => Promise<void>;
    markSelectedConversationRead: () => Promise<void>;
    deleteSelectedConversation: () => Promise<void>;
    loadFbPagePosts: () => Promise<void>;
    loadComments: (thread: CommentThreadContext | SystemPost | FbPagePost) => Promise<void>;
    hideComment: (id: string, hide: boolean) => Promise<void>;
    deleteComment: (id: string) => Promise<void>;
    replyComment: (id: string) => Promise<void>;
    hideSensitiveComments: () => Promise<void>;
    loadingGuardRef: React.MutableRefObject<Record<string, boolean>>;
}

export function FacebookInboxTab({
    fbAccounts, igAccounts, allAccounts, accountById, tokenAlerts,
    conversations, igConversations, allConversations, filteredConvs,
    convsLoading, igConvsLoading, igInboxError, totalUnread,
    selectedConv, setSelectedConv, messages, msgsLoading,
    msgText, setMsgText, sendingMsg, messagesEndRef, conversationActionLoading,
    convSearch, setConvSearch, inboxFilter, setInboxFilter,
    inboxSource, setInboxSource, selectedInboxAccount, setSelectedInboxAccount,
    selectedInboxAccounts, setSelectedInboxAccounts,
    fbPagePosts, fbPostsLoading,
    selectedPost, setSelectedPost, comments, setComments, commentsLoading,
    replyingTo, setReplyingTo, replyText, setReplyText, sendingReply,
    loadInbox, loadIgInbox, loadMessages, sendMessage, markSelectedConversationRead, deleteSelectedConversation, loadFbPagePosts,
    loadComments, hideComment, deleteComment, replyComment, hideSensitiveComments,
    loadingGuardRef,
}: FacebookInboxTabProps) {
    const navigate = useNavigate();
    const prevMsgCountRef = React.useRef(0);

    React.useEffect(() => {
        if (messages.length > prevMsgCountRef.current && !msgsLoading) {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
        prevMsgCountRef.current = messages.length;
    }, [messages.length, msgsLoading, messagesEndRef]);

    const renderPersonAvatar = (
        imageUrl: string | undefined | null,
        name: string | undefined | null,
        className: string,
        fallbackClass: string,
    ) => {
        const src = imageUrl ? resolveMediaUrl(imageUrl) : null;
        return (
            <div className={`${className} ${fallbackClass} relative overflow-hidden flex items-center justify-center text-white font-bold shrink-0`}>
                {/* Letter renders first (inline, no z-index) so img absolute covers it */}
                {name?.charAt(0)?.toUpperCase() ?? '?'}
                {src && (
                    <img
                        src={src}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                        onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    />
                )}
            </div>
        );
    };

    const fbPicUrl = (id?: string | null) =>
        id ? `https://graph.facebook.com/${id}/picture?type=normal` : undefined;

    const apiCommentAuthor = (comment: FbComment) =>
        comment.fromName?.trim() || 'Người dùng Facebook';

    const apiParticipantName = (conv: FbConversation | null | undefined) =>
        conv?.participantName?.trim() || 'Người dùng Facebook';

    const convTimestamp = (dateStr: string) => {
        const d = new Date(dateStr);
        const now = new Date();
        const isToday = d.toDateString() === now.toDateString();
        if (isToday) return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        return d.toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric', year: '2-digit' });
    };

    const displayed = filteredConvs.filter(c => {
        if (inboxFilter === 'unread') return c.unreadCount > 0;
        if (inboxFilter === 'priority') {
            const isRecent = Date.now() - new Date(c.updatedTime).getTime() < 24 * 60 * 60 * 1000;
            return c.unreadCount > 0 || hasSensitiveInfo(c.snippet) || isRecent;
        }
        return true;
    });

    const isCommentsTab = inboxSource === 'comments_fb' || inboxSource === 'comments_ig';
    const isPagesTab = inboxSource === 'pages';
    const isLoading = isCommentsTab ? fbPostsLoading : (convsLoading || igConvsLoading);
    const effectiveSelectedInboxAccounts = selectedInboxAccounts ?? (selectedInboxAccount ? [selectedInboxAccount] : []);
    const applySelectedInboxAccounts = setSelectedInboxAccounts ?? ((ids: string[]) => setSelectedInboxAccount(ids.length === 1 ? ids[0] : null));
    const commentPosts = fbPagePosts
        .filter(p => {
            if (effectiveSelectedInboxAccounts.length > 0 && !effectiveSelectedInboxAccounts.includes(p._pageId || '')) return false;
            if (convSearch) {
                const q = convSearch.toLowerCase();
                if (!(p.message || '').toLowerCase().includes(q)
                    && !(p.story || '').toLowerCase().includes(q)
                    && !p.id.toLowerCase().includes(q)) return false;
            }
            return true;
        })
        .sort((a, b) => (b.commentCount || 0) - (a.commentCount || 0) || new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime());
    const selectedFbCommentPost = selectedPost
        ? fbPagePosts.find(p => p.id === selectedPost.facebookPostId)
        : null;
    const commentStats = {
        posts: commentPosts.length,
        comments: commentPosts.reduce((sum, p) => sum + (p.commentCount || 0), 0),
        activePosts: commentPosts.filter(p => (p.commentCount || 0) > 0).length,
    };

    const inboxStats = {
        all: allConversations.length,
        messenger: conversations.length,
        instagram: igConversations.length,
        unread: totalUnread,
        needsCare: allConversations.filter(c => c.unreadCount > 0 || hasSensitiveInfo(c.snippet)).length,
        withContactInfo: allConversations.filter(c => hasSensitiveInfo(c.snippet)).length,
        fbComments: fbPagePosts.reduce((sum, p) => sum + (p.commentCount || 0), 0),
        pages: fbAccounts.length + igAccounts.length,
    };
    const activeFilterLabel = effectiveSelectedInboxAccounts.length === 0
        ? 'Tất cả trang'
        : effectiveSelectedInboxAccounts.length === 1
            ? allAccounts.find(a => a.id === effectiveSelectedInboxAccounts[0])?.accountName
            : `${effectiveSelectedInboxAccounts.length} tài khoản`;

    const sourceTabs: { key: typeof inboxSource; label: string; icon?: React.ReactNode; badge?: number }[] = [
        { key: 'all', label: 'Tất cả', badge: inboxStats.all },
        { key: 'messenger', label: 'Messenger', icon: FB_ICON, badge: inboxStats.messenger },
        { key: 'instagram', label: 'Instagram', icon: IG_ICON, badge: inboxStats.instagram },
        { key: 'comments_fb', label: 'Bình luận FB', icon: FB_ICON, badge: inboxStats.fbComments },
        { key: 'comments_ig', label: 'Bình luận IG', icon: IG_ICON },
        { key: 'pages', label: 'Trang', icon: <Globe className="w-3.5 h-3.5" />, badge: inboxStats.pages },
    ];

    return (
        <div className="flex flex-col flex-1 min-h-0">
            {/* ── Source tabs (Business Suite style) ── */}
            <div className="shrink-0 border-b border-gray-200 bg-white">
                <div className="px-4 py-3 flex items-center gap-4">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h2 className="text-base font-bold text-gray-900">Hộp thư hợp nhất</h2>
                            {inboxStats.unread > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-600 text-[11px] font-semibold">
                                    {inboxStats.unread} chưa đọc
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5 truncate">
                            Đang xem {activeFilterLabel} · {inboxStats.all} hội thoại · {inboxStats.fbComments} bình luận Facebook
                        </p>
                    </div>
                    <div className="ml-auto hidden md:grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                        <div className="px-3 py-2 rounded-lg bg-blue-50 text-blue-700">
                            <p className="font-bold text-sm">{inboxStats.messenger}</p>
                            <p>Messenger</p>
                        </div>
                        <div className="px-3 py-2 rounded-lg bg-pink-50 text-pink-700">
                            <p className="font-bold text-sm">{inboxStats.instagram}</p>
                            <p>Instagram</p>
                        </div>
                        <div className="px-3 py-2 rounded-lg bg-amber-50 text-amber-700">
                            <p className="font-bold text-sm">{inboxStats.needsCare}</p>
                            <p>Cần xử lý</p>
                        </div>
                        <div className="px-3 py-2 rounded-lg bg-slate-50 text-slate-700">
                            <p className="font-bold text-sm">{inboxStats.withContactInfo}</p>
                            <p>Có liên hệ</p>
                        </div>
                    </div>
                </div>
                <div className="flex items-center px-2 overflow-x-auto">
                    {sourceTabs.map(st => (
                        <button
                            key={st.key}
                            onClick={() => {
                                setInboxSource(st.key);
                                setSelectedConv(null);
                                setSelectedPost(null);
                                setComments([]);
                            }}
                            className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                                inboxSource === st.key
                                    ? 'border-blue-600 text-blue-600'
                                    : 'border-transparent text-gray-500 hover:text-gray-800'
                            }`}
                        >
                            {st.icon && <span className="opacity-80">{st.icon}</span>}
                            {st.label}
                            {typeof st.badge === 'number' && st.badge > 0 && (
                                <span className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                    inboxSource === st.key ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-500'
                                }`}>
                                    {st.badge > 99 ? '99+' : st.badge}
                                </span>
                            )}
                        </button>
                    ))}
                    <button
                        onClick={() => {
                            if (inboxSource === 'comments_fb') {
                                swrDel('fbPosts_'); loadingGuardRef.current['fbPagePosts'] = false;
                                loadFbPagePosts();
                            } else {
                                swrDel('fbInbox_'); loadingGuardRef.current['inbox'] = false;
                                swrDel('igInbox_'); loadingGuardRef.current['igInbox'] = false;
                                loadInbox(); loadIgInbox();
                            }
                        }}
                        className="ml-auto p-2 hover:bg-gray-100 rounded-lg text-gray-500 shrink-0 mr-1"
                        title="Làm mới"
                    >
                        {isLoading
                            ? <div className="w-3.5 h-3.5 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                            : <RefreshCw className="w-3.5 h-3.5" />
                        }
                    </button>
                </div>
            </div>

            {/* ── Pages management tab in inbox ── */}
            {isPagesTab ? (() => {
                const unreadByPage = allConversations.reduce<Record<string, number>>((acc, c) => {
                    const key = c._pageId || '';
                    acc[key] = (acc[key] || 0) + (c.unreadCount || 0);
                    return acc;
                }, {});
                const allPages = [
                    ...fbAccounts.map(a => ({ account: a, platform: 'facebook' as const, needsReconnect: tokenAlerts.some(t => t.id === a.id) })),
                    ...igAccounts.map(a => ({ account: a, platform: 'instagram' as const, needsReconnect: tokenAlerts.some(t => t.id === a.id) })),
                ];
                return (
                    <div className="flex-1 overflow-auto bg-gray-50">
                        <div className="p-6 max-w-5xl mx-auto">
                            <div className="flex items-center justify-between mb-5">
                                <div>
                                    <h2 className="text-lg font-bold text-gray-900">Quản lý trang</h2>
                                    <p className="text-sm text-gray-500 mt-0.5">Chọn một trang để xem hộp thư tương ứng.</p>
                                </div>
                                <button onClick={() => navigate('/platforms')}
                                    className="flex items-center gap-2 px-3 py-2 bg-blue-600 text-white text-xs font-semibold rounded-md hover:bg-blue-700">
                                    <Users className="w-3.5 h-3.5" /> Kết nối thêm trang
                                </button>
                            </div>

                            {tokenAlerts.length > 0 && (
                                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3">
                                    <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                                    <p className="text-xs text-red-600 flex-1">
                                        {tokenAlerts.length} trang cần kết nối lại: <strong>{tokenAlerts.map(t => t.accountName).join(', ')}</strong>
                                    </p>
                                    <button onClick={() => navigate('/platforms')} className="text-xs font-semibold text-red-600 hover:underline shrink-0">Kết nối lại →</button>
                                </div>
                            )}

                            {allPages.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-20 text-center">
                                    <Globe className="w-12 h-12 text-gray-200 mb-3" />
                                    <p className="text-sm font-medium text-gray-600">Chưa có trang nào được kết nối</p>
                                    <button onClick={() => navigate('/platforms')} className="mt-3 px-4 py-2 bg-blue-600 text-white text-sm rounded-md">Kết nối ngay</button>
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {allPages.map(({ account, platform, needsReconnect }) => {
                                        const unread = unreadByPage[account.id] || 0;
                                        const isFb = platform === 'facebook';
                                        return (
                                            <div key={account.id} className={`bg-white rounded-xl border ${needsReconnect ? 'border-red-200' : 'border-gray-200'} shadow-sm hover:shadow-md transition-shadow p-4`}>
                                                <div className="flex items-center gap-3 mb-3">
                                                    <div className="relative shrink-0">
                                                        {account.avatarUrl ? (
                                                            <img src={account.avatarUrl} alt="" className="w-12 h-12 rounded-full object-cover border border-gray-200" />
                                                        ) : (
                                                            <div className={`w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-lg ${isFb ? 'bg-[#1877F2]' : 'bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888]'}`}>
                                                                {account.accountName?.charAt(0)?.toUpperCase() || (isFb ? 'F' : 'I')}
                                                            </div>
                                                        )}
                                                        <span className="absolute -bottom-1 -right-1 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-gray-200 shadow-sm">
                                                            {isFb ? FB_ICON : IG_ICON}
                                                        </span>
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="font-semibold text-gray-900 text-sm truncate">{account.accountName}</p>
                                                        <p className="text-xs text-gray-400">{isFb ? 'Facebook Page' : 'Instagram Business'}</p>
                                                        <div className="mt-1">
                                                            {needsReconnect ? (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-red-50 text-red-600 text-[10px] font-medium rounded border border-red-200">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />Token hết hạn
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-green-50 text-green-600 text-[10px] font-medium rounded border border-green-200">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />Hoạt động
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    {unread > 0 && (
                                                        <span className="shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                                                            {unread > 99 ? '99+' : unread}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex gap-2 mt-2">
                                                    {isFb ? (
                                                        <>
                                                            <button
                                                                onClick={() => { setInboxSource('messenger'); setSelectedInboxAccount(account.id); }}
                                                                className="flex-1 text-xs font-medium px-2 py-1.5 bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100"
                                                            >
                                                                Messenger
                                                            </button>
                                                            <button
                                                                onClick={() => { setInboxSource('comments_fb'); setSelectedInboxAccount(account.id); }}
                                                                className="flex-1 text-xs font-medium px-2 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200"
                                                            >
                                                                Bình luận
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <button
                                                                onClick={() => { setInboxSource('instagram'); setSelectedInboxAccount(account.id); }}
                                                                className="flex-1 text-xs font-medium px-2 py-1.5 bg-purple-50 text-purple-700 rounded-md hover:bg-purple-100"
                                                            >
                                                                DM Instagram
                                                            </button>
                                                            <button
                                                                onClick={() => { setInboxSource('comments_ig'); setSelectedInboxAccount(account.id); }}
                                                                className="flex-1 text-xs font-medium px-2 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200"
                                                            >
                                                                Bình luận
                                                            </button>
                                                        </>
                                                    )}
                                                    {needsReconnect && (
                                                        <button
                                                            onClick={() => navigate('/platforms')}
                                                            className="px-2 py-1.5 text-xs font-medium bg-red-50 text-red-600 rounded-md hover:bg-red-100"
                                                        >
                                                            Kết nối lại
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                );
            })() : isCommentsTab ? (
                inboxSource === 'comments_ig' ? (
                    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                        <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center">
                            <MessageCircle className="w-8 h-8 text-gray-300" />
                        </div>
                        <div className="text-center">
                            <p className="text-sm font-medium text-gray-600">Bình luận trên Instagram</p>
                            <p className="text-xs text-gray-400 mt-1">Instagram comment đang quản lý trong trang Instagram Manager.</p>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-1 min-h-0 flex-col lg:flex-row bg-slate-50">
                        {/* Left: post list — hidden on mobile when a comment thread is open */}
                        <div className={`w-full lg:w-96 bg-white lg:border-b-0 lg:border-r border-gray-200 flex-col shrink-0 overflow-hidden ${selectedPost ? 'hidden lg:flex' : 'flex border-b'}`}>
                            <div className="p-4 border-b border-gray-100 space-y-3 shrink-0">
                                <div>
                                    <p className="text-sm font-bold text-gray-900">Bình luận Facebook</p>
                                    <p className="text-xs text-gray-500 mt-0.5">{commentStats.posts} bài viết · {socialFmtNum(commentStats.comments)} bình luận đang theo dõi</p>
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                    <div className="rounded-lg bg-blue-50 border border-blue-100 px-2.5 py-2">
                                        <p className="text-sm font-bold text-blue-700">{commentStats.posts}</p>
                                        <p className="text-[11px] text-blue-600">Bài viết</p>
                                    </div>
                                    <div className="rounded-lg bg-amber-50 border border-amber-100 px-2.5 py-2">
                                        <p className="text-sm font-bold text-amber-700">{socialFmtNum(commentStats.comments)}</p>
                                        <p className="text-[11px] text-amber-600">Bình luận</p>
                                    </div>
                                    <div className="rounded-lg bg-emerald-50 border border-emerald-100 px-2.5 py-2">
                                        <p className="text-sm font-bold text-emerald-700">{commentStats.activePosts}</p>
                                        <p className="text-[11px] text-emerald-600">Có tương tác</p>
                                    </div>
                                </div>
                                <div className="relative">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                                    <input
                                        value={convSearch}
                                        onChange={e => setConvSearch(e.target.value)}
                                        placeholder="Tìm bài viết, nội dung hoặc ID..."
                                        className="w-full pl-10 pr-3 py-2.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400"
                                    />
                                </div>
                                {fbAccounts.length > 1 && (
                                    <UnifiedAccountSelector
                                        accounts={fbAccounts}
                                        selectedAccountIds={effectiveSelectedInboxAccounts}
                                        onApply={applySelectedInboxAccounts}
                                        tokenAlerts={tokenAlerts}
                                        syncing={fbPostsLoading}
                                        compact
                                    />
                                )}
                                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                                    Sắp xếp theo bài có nhiều bình luận nhất, sau đó đến bài mới nhất.
                                </div>
                            </div>

                            <div className="flex-1 overflow-y-auto">
                                {fbPostsLoading && commentPosts.length === 0 ? (
                                    <div className="flex justify-center py-16">
                                        <div className="w-7 h-7 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                    </div>
                                ) : commentPosts.length === 0 ? (
                                    <div className="text-center py-16 px-5">
                                        <MessageCircle className="w-10 h-10 mx-auto mb-3 text-gray-200" />
                                        <p className="text-sm font-medium text-gray-500">Chưa có bài viết/comment phù hợp</p>
                                        <p className="text-xs text-gray-400 mt-1">Thử đồng bộ hoặc đổi khoảng thời gian ở tab Nội dung.</p>
                                    </div>
                                ) : commentPosts.map(post => {
                                    const selected = selectedPost?.facebookPostId === post.id;
                                    const text = post.message || post.story || 'Bài viết Facebook';
                                    return (
                                        <button key={post.id} onClick={() => loadComments(post)}
                                            className={`w-full text-left px-4 py-4 border-b border-gray-100 flex gap-3 transition-colors ${selected ? 'bg-blue-50 border-l-4 border-l-blue-600' : 'hover:bg-gray-50 border-l-4 border-l-transparent'}`}>
                                            <div className="relative shrink-0">
                                                {post.fullPicture ? (
                                                    <img src={post.fullPicture} alt="" className="w-12 h-12 rounded-full object-cover border border-gray-200" />
                                                ) : (
                                                    <div className="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center">
                                                        <MessageCircle className="w-5 h-5 text-blue-400" />
                                                    </div>
                                                )}
                                                <span className="absolute -bottom-1 -right-1 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-gray-200">{FB_ICON}</span>
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="text-sm font-medium text-gray-800 truncate">{text}</p>
                                                    <span className="text-xs text-gray-400 shrink-0">{convTimestamp(post.createdTime)}</span>
                                                </div>
                                                <p className="text-xs text-gray-500 truncate mt-1">{post._pageName || 'Facebook Page'} · {socialFmtNum(post.commentCount ?? 0)} bình luận</p>
                                                <div className="flex items-center gap-3 mt-2 text-xs text-gray-400">
                                                    <span className="flex items-center gap-1"><ThumbsUp className="w-3.5 h-3.5" />{socialFmtNum(post.likeCount ?? 0)}</span>
                                                    <span className="flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5" />{socialFmtNum(post.commentCount ?? 0)}</span>
                                                    <span>{timeAgo(post.createdTime)}</span>
                                                </div>
                                                <div className="mt-2 flex items-center gap-1.5">
                                                    {(post.commentCount || 0) > 0 ? (
                                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-medium">Cần theo dõi</span>
                                                    ) : (
                                                        <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 text-[10px] font-medium">Chưa có bình luận</span>
                                                    )}
                                                    {post.hasInsightsData ? (
                                                        <span className="px-1.5 py-0.5 rounded bg-green-100 text-green-700 text-[10px] font-medium">Có insights</span>
                                                    ) : (
                                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-medium">Thiếu insights</span>
                                                    )}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Right: comment thread — hidden on mobile when no post selected */}
                        <div className={`flex-1 flex-col min-w-0 min-h-[400px] lg:min-h-[520px] ${selectedPost ? 'flex' : 'hidden lg:flex'}`}>
                            {!selectedPost ? (
                                <div className="flex-1 flex flex-col items-center justify-center text-gray-400 gap-3">
                                    <div className="w-16 h-16 rounded-2xl bg-white flex items-center justify-center shadow-sm">
                                        <MessageCircle className="w-8 h-8 text-gray-300" />
                                    </div>
                                    <div className="text-center">
                                        <p className="text-sm font-medium text-gray-600">Bình luận trên Facebook</p>
                                        <p className="text-xs text-gray-400 mt-1">Chọn một bài viết bên trái để đồng bộ và trả lời comment.</p>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="px-3 lg:px-5 py-3 lg:py-4 bg-white border-b border-gray-200 flex items-center gap-2 lg:gap-4 shrink-0">
                                        {/* Back button — mobile only */}
                                        <button onClick={() => setSelectedPost(null)} className="lg:hidden p-2 -ml-1 rounded-lg hover:bg-gray-100 text-gray-600 shrink-0" aria-label="Quay lại">
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
                                        </button>
                                        <div className="flex-1 min-w-0">
                                            <h3 className="font-semibold text-gray-900 truncate text-sm lg:text-base">{selectedPost.content}</h3>
                                            <p className="text-xs lg:text-sm text-gray-500">
                                                {selectedPost.pageName || 'Facebook Page'} · {flattenComments(comments).length} bình luận
                                            </p>
                                        </div>
                                        <button className="hidden sm:block px-3 lg:px-4 py-2 bg-blue-600 text-white text-xs lg:text-sm font-semibold rounded-md hover:bg-blue-700 shrink-0">Tạo QC</button>
                                        <button onClick={hideSensitiveComments} className="p-2 border border-gray-300 rounded-md text-amber-600 hover:bg-amber-50 shrink-0" title="Ẩn SĐT/email">
                                            <EyeOff className="w-4 h-4" />
                                        </button>
                                        <button onClick={() => loadComments(selectedPost)} className="p-2 border border-gray-300 rounded-md text-gray-600 hover:bg-gray-50 shrink-0" title="Đồng bộ">
                                            <RefreshCw className={`w-4 h-4 ${commentsLoading ? 'animate-spin text-blue-500' : ''}`} />
                                        </button>
                                        <button className="hidden sm:block p-2 border border-gray-300 rounded-md text-gray-600 hover:bg-gray-50 shrink-0">
                                            <CheckCircle2 className="w-4 h-4" />
                                        </button>
                                    </div>

                                    <div className="flex-1 overflow-y-auto p-6">
                                        {selectedFbCommentPost?.fullPicture && (
                                            <div className="max-w-xl mx-auto bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden mb-4">
                                                <img src={selectedFbCommentPost.fullPicture} alt="" className="w-full max-h-72 object-cover" />
                                                <div className="px-4 py-3 border-t border-gray-100">
                                                    <p className="text-sm text-gray-700 whitespace-pre-line">{selectedFbCommentPost.message || selectedFbCommentPost.story}</p>
                                                    <div className="flex items-center gap-5 mt-3 text-sm text-gray-500">
                                                        <span className="flex items-center gap-1"><ThumbsUp className="w-4 h-4 text-blue-500" />{socialFmtNum(selectedFbCommentPost.likeCount ?? 0)}</span>
                                                        <span className="flex items-center gap-1"><MessageCircle className="w-4 h-4" />{socialFmtNum(selectedFbCommentPost.commentCount ?? 0)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {commentsLoading ? (
                                            <div className="flex justify-center py-16">
                                                <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                            </div>
                                        ) : comments.length === 0 ? (
                                            <div className="text-center py-16 text-gray-400">
                                                <MessageCircle className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                                                <p className="text-sm">Bài viết này chưa có bình luận.</p>
                                            </div>
                                        ) : (
                                            <div className="max-w-xl mx-auto space-y-4">
                                                {comments.map((comment: FbComment) => (
                                                    <div key={comment.id} className="flex gap-3">
                                                        {renderPersonAvatar(comment.fromPicture || fbPicUrl(comment.fromId), apiCommentAuthor(comment), 'w-9 h-9 rounded-full text-sm border border-gray-100', 'bg-gray-300')}
                                                        <div className="flex-1 min-w-0">
                                                            <div className={`inline-block max-w-full rounded-2xl px-4 py-2 ${comment.isHidden ? 'bg-gray-200 opacity-60' : 'bg-white shadow-sm border border-gray-100'}`}>
                                                                <div className="flex items-center gap-2">
                                                                    <p className="text-sm font-semibold text-gray-900">{apiCommentAuthor(comment) || 'Người dùng Facebook'}</p>
                                                                    {hasSensitiveInfo(comment.message) && <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded">Nhạy cảm</span>}
                                                                    {comment.isHidden && <span className="text-[10px] px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded">Đã ẩn</span>}
                                                                </div>
                                                                <p className="text-sm text-gray-700 mt-0.5 whitespace-pre-line">{comment.message}</p>
                                                            </div>
                                                            <div className="flex items-center gap-3 mt-1 ml-2 text-xs text-gray-500">
                                                                <span>{timeAgo(comment.createdTime)}</span>
                                                                {(comment.likeCount ?? 0) > 0 && <span className="flex items-center gap-0.5"><ThumbsUp className="w-3 h-3 text-blue-500" />{comment.likeCount ?? 0}</span>}
                                                                <button onClick={() => setReplyingTo(replyingTo === comment.id ? null : comment.id)} className="font-semibold hover:underline">Trả lời</button>
                                                                <button onClick={() => hideComment(comment.id, !comment.isHidden)} className="font-semibold hover:underline">{comment.isHidden ? 'Hiện' : 'Ẩn'}</button>
                                                                <button onClick={() => deleteComment(comment.id)} className="font-semibold text-red-500 hover:underline">Xóa</button>
                                                            </div>

                                                            {comment.replies && comment.replies.length > 0 && (
                                                                <div className="mt-3 space-y-2 ml-8">
                                                                    {comment.replies.map((reply: FbComment) => (
                                                                        <div key={reply.id} className="flex gap-2">
                                                                            {renderPersonAvatar(reply.fromPicture || fbPicUrl(reply.fromId), apiCommentAuthor(reply), 'w-7 h-7 rounded-full text-[10px] border border-gray-100', 'bg-gray-300')}
                                                                            <div className="flex-1">
                                                                                <div className={`inline-block rounded-2xl px-3 py-2 ${reply.isHidden ? 'bg-gray-100 opacity-60' : 'bg-blue-50'}`}>
                                                                                    <p className="text-xs font-semibold text-blue-900">{apiCommentAuthor(reply) || 'Người dùng Facebook'}</p>
                                                                                    <p className="text-sm text-gray-700">{reply.message}</p>
                                                                                </div>
                                                                                <div className="flex items-center gap-2 mt-0.5 ml-2 text-xs text-gray-400">
                                                                                    <span>{timeAgo(reply.createdTime)}</span>
                                                                                    {(reply.likeCount ?? 0) > 0 && <span className="flex items-center gap-0.5"><ThumbsUp className="w-3 h-3 text-blue-500" />{reply.likeCount ?? 0}</span>}
                                                                                </div>
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {replyingTo === comment.id && (
                                                                <div className="mt-3 flex gap-2">
                                                                    <input
                                                                        value={replyText}
                                                                        onChange={e => setReplyText(e.target.value)}
                                                                        onKeyDown={e => e.key === 'Enter' && !e.shiftKey && replyComment(comment.id)}
                                                                        placeholder={`Trả lời với vai trò ${selectedPost.pageName || 'Page'}`}
                                                                        className="flex-1 px-4 py-2 bg-white border border-gray-200 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                                                                        autoFocus
                                                                    />
                                                                    <button disabled={sendingReply || !replyText.trim()} onClick={() => replyComment(comment.id)}
                                                                        className="p-2 bg-blue-600 text-white rounded-full disabled:opacity-50">
                                                                        <Send className="w-4 h-4" />
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="bg-white border-t border-gray-200 px-5 py-3 flex items-center gap-3 shrink-0">
                                        {(() => {
                                            const commentPageAccount = fbAccounts.find(a => a.id === selectedFbCommentPost?._pageId);
                                            return (
                                                <div className="relative shrink-0">
                                                    {renderPersonAvatar(
                                                        commentPageAccount?.avatarUrl,
                                                        commentPageAccount?.accountName || selectedPost.pageName,
                                                        'w-9 h-9 rounded-full text-sm',
                                                        'bg-[#1877F2]',
                                                    )}
                                                    <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-white rounded-full flex items-center justify-center border border-gray-100 shadow-sm">
                                                        {FB_ICON}
                                                    </span>
                                                </div>
                                            );
                                        })()}
                                        <div className="flex-1 px-4 py-2.5 bg-gray-100 rounded-full text-sm text-gray-500">
                                            Chọn một bình luận phía trên để trả lời với vai trò {selectedPost.pageName || 'Page'}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )
            ) : (
                /* ── 3-column layout ── */
                <div className="flex flex-1 min-h-0 flex-col lg:flex-row bg-gray-50">
                    {/* Left: conversation list — hidden on mobile when a conv is open */}
                    <div className={`w-full lg:w-96 lg:border-b-0 lg:border-r border-gray-200 bg-white flex-col shrink-0 overflow-hidden ${selectedConv ? 'hidden lg:flex' : 'flex border-b'}`}>
                        <div className="px-4 py-3 border-b border-gray-100 shrink-0">
                            <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-gray-900">Danh sách cần xử lý</p>
                                    <p className="text-xs text-gray-500 mt-0.5">{displayed.length} hội thoại đang hiển thị</p>
                                </div>
                                <button
                                    onClick={() => {
                                        setConvSearch('');
                                        setInboxFilter('all');
                                        setSelectedInboxAccount(null);
                                    }}
                                    className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-md text-gray-600 hover:bg-gray-50"
                                >
                                    Xóa lọc
                                </button>
                            </div>
                            <div className="grid grid-cols-3 gap-2 mt-3">
                                <div className="rounded-lg border border-gray-100 px-2.5 py-2">
                                    <p className="text-sm font-bold text-gray-900">{filteredConvs.length}</p>
                                    <p className="text-[11px] text-gray-500">Tổng</p>
                                </div>
                                <div className="rounded-lg border border-red-100 bg-red-50 px-2.5 py-2">
                                    <p className="text-sm font-bold text-red-600">{filteredConvs.filter(c => c.unreadCount > 0).length}</p>
                                    <p className="text-[11px] text-red-500">Chưa đọc</p>
                                </div>
                                <div className="rounded-lg border border-amber-100 bg-amber-50 px-2.5 py-2">
                                    <p className="text-sm font-bold text-amber-700">{filteredConvs.filter(c => hasSensitiveInfo(c.snippet)).length}</p>
                                    <p className="text-[11px] text-amber-600">Có SĐT/email</p>
                                </div>
                            </div>
                        </div>

                        {/* Search */}
                        <div className="px-4 pt-3 pb-2 shrink-0">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                                <input
                                    value={convSearch}
                                    onChange={e => setConvSearch(e.target.value)}
                                    placeholder="Tìm tên khách, nội dung, SĐT/email..."
                                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 focus:bg-white transition-colors"
                                />
                            </div>
                        </div>

                        {/* Filter tabs */}
                        <div className="flex items-center gap-1 px-4 pb-3 border-b border-gray-100 shrink-0">
                            {([
                                { key: 'all' as const, label: 'Tất cả', count: filteredConvs.length },
                                { key: 'unread' as const, label: 'Chưa đọc', count: filteredConvs.filter(c => c.unreadCount > 0).length },
                                { key: 'priority' as const, label: 'Ưu tiên', count: filteredConvs.filter(c => c.unreadCount > 0 || hasSensitiveInfo(c.snippet) || Date.now() - new Date(c.updatedTime).getTime() < 24 * 60 * 60 * 1000).length },
                            ]).map(f => (
                                <button
                                    key={f.key}
                                    onClick={() => setInboxFilter(f.key)}
                                    className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap rounded-full border transition-colors ${
                                        inboxFilter === f.key
                                            ? 'bg-blue-600 border-blue-600 text-white'
                                            : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
                                    }`}
                                >
                                    {f.label}
                                    {f.count > 0 && (
                                        <span className={`ml-1.5 px-1.5 py-0.5 text-[9px] font-bold rounded-full ${inboxFilter === f.key ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'}`}>
                                            {f.count > 99 ? '99+' : f.count}
                                        </span>
                                    )}
                                </button>
                            ))}
                        </div>

                        {/* IG DM error banner */}
                        {igInboxError && (inboxSource === 'all' || inboxSource === 'instagram') && (
                            <div className="mx-3 mt-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 leading-snug shrink-0">
                                <span className="font-medium">Instagram DM:</span> {igInboxError}
                            </div>
                        )}

                        {/* Conversation list */}
                        <div className="flex-1 overflow-y-auto">
                            {isLoading && displayed.length === 0 ? (
                                <div className="flex justify-center py-12">
                                    <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                </div>
                            ) : displayed.length === 0 ? (
                                <div className="text-center py-16 px-4">
                                    <MessageCircle className="w-10 h-10 mx-auto mb-3 text-gray-200" />
                                    <p className="text-sm font-medium text-gray-500">Không có hội thoại phù hợp</p>
                                    <p className="text-xs text-gray-400 mt-1">Thử đổi bộ lọc hoặc tìm bằng từ khóa khác.</p>
                                </div>
                            ) : displayed.map(conv => {
                                const isSelected = selectedConv?.id === conv.id;
                                const isUnread = conv.unreadCount > 0;
                                const isIg = conv._platform === 3;
                                const sensitive = hasSensitiveInfo(conv.snippet);
                                const avatarClass = isIg
                                    ? 'bg-gradient-to-tr from-pink-400 to-purple-500'
                                    : 'bg-gradient-to-tr from-blue-400 to-indigo-500';
                                return (
                                    <button
                                        key={`${conv._platform}-${conv.id}`}
                                        onClick={() => loadMessages(conv)}
                                        className={`w-full text-left px-4 py-3 border-b transition-colors flex items-start gap-3 ${
                                            isSelected
                                                ? 'bg-blue-50 border-blue-100 border-l-4 border-l-blue-600'
                                                : isUnread
                                                    ? 'bg-slate-100 border-slate-200 border-l-4 border-l-slate-900 hover:bg-slate-100'
                                                    : 'border-gray-100 hover:bg-gray-50 border-l-4 border-l-transparent'
                                        }`}
                                    >
                                        {/* Avatar with platform badge */}
                                        <div className="relative shrink-0 mt-0.5">
                                            {renderPersonAvatar(conv.participantPicture || fbPicUrl(conv.participantId), apiParticipantName(conv), 'w-10 h-10 rounded-full text-sm', avatarClass)}
                                            <span className="absolute -bottom-1 -right-1 w-5 h-5 bg-white rounded-full flex items-center justify-center shadow-sm border border-gray-100">
                                                {isIg ? IG_ICON : FB_ICON}
                                            </span>
                                            {isUnread && (
                                                <span className="absolute -top-0.5 -left-0.5 h-3 w-3 rounded-full bg-blue-600 ring-2 ring-white" />
                                            )}
                                        </div>

                                        {/* Content */}
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-baseline justify-between gap-1 mb-0.5">
                                                <span className={`text-sm truncate ${isUnread ? 'font-bold text-gray-950' : 'font-medium text-gray-700'}`}>
                                                    {apiParticipantName(conv)}
                                                </span>
                                                <span className={`text-[10px] shrink-0 tabular-nums ${isUnread ? 'font-bold text-gray-900' : 'text-gray-400'}`}>
                                                    {convTimestamp(conv.updatedTime)}
                                                </span>
                                            </div>
                                            <p className={`text-xs truncate ${isUnread ? 'font-semibold text-gray-700' : 'text-gray-400'}`}>
                                                {conv.snippet == null
                                                    ? <span className="animate-pulse tracking-widest">···</span>
                                                    : conv.snippet || 'Không có nội dung'}
                                            </p>
                                            <div className="flex items-center gap-1.5 mt-1.5">
                                                {conv._pageName && (
                                                    <span className={`text-[10px] truncate max-w-[150px] ${isIg ? 'text-pink-500' : 'text-blue-500'}`}>{conv._pageName}</span>
                                                )}
                                                {isUnread ? (
                                                    <span className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold shadow-sm">
                                                        Chưa đọc · {conv.unreadCount}
                                                    </span>
                                                ) : (
                                                    <span className="px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 text-[10px] font-medium">Đã đọc</span>
                                                )}
                                                {sensitive && (
                                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-medium">Có liên hệ</span>
                                                )}
                                                {isUnread && (
                                                    <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-600 text-[10px] font-medium">{conv.unreadCount} mới</span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Unread dot */}
                                        {isUnread && !isSelected && (
                                            <span className="w-2.5 h-2.5 bg-slate-900 rounded-full shrink-0 mt-2 shadow-sm" />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Center: message thread — hidden on mobile when no conv selected */}
                    <div className={`flex-1 flex-col min-w-0 ${selectedConv ? 'flex' : 'hidden lg:flex'}`}>
                        {!selectedConv ? (
                            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 gap-4 p-6">
                                <div className="w-16 h-16 rounded-2xl bg-white border border-gray-200 flex items-center justify-center shadow-sm">
                                    <MessageCircle className="w-8 h-8 text-gray-300" />
                                </div>
                                <div className="text-center">
                                    <p className="text-sm font-medium text-gray-600">Chọn một cuộc hội thoại</p>
                                    <p className="text-xs text-gray-400 mt-1">để xem và trả lời tin nhắn</p>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full max-w-md">
                                    <div className="rounded-lg border border-gray-200 bg-white p-3 text-center">
                                        <p className="text-lg font-bold text-gray-900">{displayed.length}</p>
                                        <p className="text-[11px] text-gray-500">Đang hiển thị</p>
                                    </div>
                                    <div className="rounded-lg border border-red-100 bg-red-50 p-3 text-center">
                                        <p className="text-lg font-bold text-red-600">{displayed.filter(c => c.unreadCount > 0).length}</p>
                                        <p className="text-[11px] text-red-500">Chưa đọc</p>
                                    </div>
                                    <div className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-center">
                                        <p className="text-lg font-bold text-amber-700">{displayed.filter(c => hasSensitiveInfo(c.snippet)).length}</p>
                                        <p className="text-[11px] text-amber-600">Có liên hệ</p>
                                    </div>
                                </div>
                            </div>
                        ) : (() => {
                            const isIgConv = selectedConv._platform === 3;
                            const ownerAccount = accountById.get(selectedConv._pageId || '');
                            const selectedHasContactInfo = hasSensitiveInfo(selectedConv.snippet);
                            const avatarClass = isIgConv
                                ? 'bg-gradient-to-tr from-pink-400 to-purple-500'
                                : 'bg-gradient-to-tr from-blue-400 to-indigo-500';
                            return (
                                <>
                                    {/* Thread header */}
                                    <div className="px-3 lg:px-5 py-3 border-b border-gray-100 flex items-center gap-2 lg:gap-3 bg-white shrink-0">
                                        {/* Back button — mobile only */}
                                        <button onClick={() => setSelectedConv(null)} className="lg:hidden p-2 -ml-1 rounded-lg hover:bg-gray-100 text-gray-600 shrink-0" aria-label="Quay lại">
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/></svg>
                                        </button>
                                        <div className="relative shrink-0">
                                            {renderPersonAvatar(selectedConv.participantPicture || fbPicUrl(selectedConv.participantId), apiParticipantName(selectedConv), 'w-9 h-9 lg:w-10 lg:h-10 rounded-full text-sm', avatarClass)}
                                            <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-white rounded-full flex items-center justify-center">
                                                {isIgConv ? IG_ICON : FB_ICON}
                                            </span>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-semibold text-gray-900 truncate">{apiParticipantName(selectedConv)}</p>
                                            <div className="flex items-center gap-2 mt-0.5 text-[11px] text-gray-500 flex-wrap">
                                                {selectedConv.unreadCount > 0 ? (
                                                    <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-white font-bold">
                                                        Chưa đọc · {selectedConv.unreadCount}
                                                    </span>
                                                ) : (
                                                    <span className="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-green-700 font-semibold">Đã đọc</span>
                                                )}
                                                <span className="truncate">{isIgConv ? 'Instagram' : 'Messenger'} · {selectedConv._pageName || ownerAccount?.accountName || 'Trang'}</span>
                                                {selectedConv.unreadCount > 0 && <span className="shrink-0 text-red-600 font-semibold">{selectedConv.unreadCount} chưa đọc</span>}
                                                {selectedHasContactInfo && <span className="shrink-0 text-amber-700 font-semibold">Có SĐT/email</span>}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-0.5 shrink-0">
                                            <button
                                                type="button"
                                                title="Xoa doan hoi thoai"
                                                onClick={deleteSelectedConversation}
                                                disabled={conversationActionLoading === 'delete'}
                                                className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                {conversationActionLoading === 'delete'
                                                    ? <Loader2 className="w-4 h-4 animate-spin" />
                                                    : <Trash2 className="w-4 h-4" />}
                                            </button>
                                            <button
                                                type="button"
                                                title="Danh dau da doc"
                                                onClick={markSelectedConversationRead}
                                                disabled={conversationActionLoading === 'read' || selectedConv.unreadCount === 0}
                                                className="p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                            >
                                                {conversationActionLoading === 'read'
                                                    ? <Loader2 className="w-4 h-4 animate-spin" />
                                                    : <MailOpen className="w-4 h-4" />}
                                            </button>
                                            {false && [
                                                { title: 'Đánh dấu quan trọng', icon: <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg> },
                                                { title: 'Đánh dấu đã đọc', icon: <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8"><polyline points="20 6 9 17 4 12" /></svg> },
                                            ].map((btn, i) => (
                                                <button key={i} title={btn.title} className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors">
                                                    {btn.icon}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Messages */}
                                    <div className="flex-1 overflow-y-auto p-5 space-y-1 bg-slate-50">
                                        {msgsLoading ? (
                                            <div className="flex justify-center py-8">
                                                <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                            </div>
                                        ) : messages.length === 0 ? (
                                            <div className="text-center py-16 text-gray-400 text-sm">
                                                <MessageCircle className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                                                <p className="font-medium text-gray-500">Chưa có tin nhắn nào</p>
                                                <p className="text-xs mt-1">Khi khách hàng nhắn tin, nội dung sẽ xuất hiện tại đây.</p>
                                            </div>
                                        ) : (() => {
                                            let lastDate = '';
                                            return messages.map(msg => {
                                                const d = new Date(msg.createdTime);
                                                const dateStr = d.toLocaleDateString('vi-VN');
                                                const showDate = dateStr !== lastDate;
                                                lastDate = dateStr;
                                                return (
                                                    <div key={msg.id}>
                                                        {showDate && (
                                                            <div className="flex items-center gap-3 my-3">
                                                                <div className="flex-1 border-t border-gray-200" />
                                                                <span className="text-[10px] text-gray-400 px-2">
                                                                    {d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                                                </span>
                                                                <div className="flex-1 border-t border-gray-200" />
                                                            </div>
                                                        )}
                                                        <div className={`flex items-end gap-2 mb-1 ${msg.isFromPage ? 'justify-end' : 'justify-start'}`}>
                                                            {!msg.isFromPage && (
                                                                <div className="mb-1">
                                                                    {renderPersonAvatar(msg.fromPicture || fbPicUrl(msg.fromId) || selectedConv.participantPicture || fbPicUrl(selectedConv.participantId), msg.fromName || apiParticipantName(selectedConv), 'w-7 h-7 rounded-full text-[10px]', avatarClass)}
                                                                </div>
                                                            )}
                                                            <div className="max-w-[65%] group relative">
                                                                <div className={`px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                                                                    msg.isFromPage
                                                                        ? (isIgConv ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white' : 'bg-blue-600 text-white') + ' rounded-2xl rounded-br-sm'
                                                                        : 'bg-white text-gray-800 rounded-2xl rounded-bl-sm border border-gray-100'
                                                                }`}>
                                                                    {msg.message || <span className="italic opacity-60">[Nội dung đa phương tiện]</span>}
                                                                </div>
                                                                <p className={`text-[10px] mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity ${msg.isFromPage ? 'text-right text-gray-400' : 'text-gray-400'}`}>
                                                                    {d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                                                                </p>
                                                            </div>
                                                            {msg.isFromPage && (
                                                                <div className="mb-1 relative shrink-0">
                                                                    {renderPersonAvatar(
                                                                        ownerAccount?.avatarUrl,
                                                                        ownerAccount?.accountName,
                                                                        'w-7 h-7 rounded-full text-[10px]',
                                                                        isIgConv ? 'bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888]' : 'bg-[#1877F2]',
                                                                    )}
                                                                    <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-white rounded-full flex items-center justify-center border border-gray-100 shadow-sm">
                                                                        {isIgConv ? IG_ICON : FB_ICON}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            });
                                        })()}
                                        <div ref={messagesEndRef} />
                                    </div>

                                    {/* Reply input */}
                                    <div className="border-t border-gray-100 bg-white shrink-0">
                                        <div className="px-4 py-2 border-b border-gray-50 flex items-center justify-between gap-2">
                                            <span className="text-xs text-gray-500 flex items-center gap-1.5">
                                                <span className="opacity-70">{isIgConv ? IG_ICON : FB_ICON}</span>
                                                {isIgConv ? 'Trả lời trong Instagram' : 'Trả lời trong Messenger'}
                                            </span>
                                            <span className="hidden sm:inline text-[11px] text-gray-400">Enter để gửi · Shift Enter xuống dòng</span>
                                        </div>
                                        <div className="p-3 flex items-end gap-2">
                                            <div className="mb-1 relative shrink-0">
                                                {renderPersonAvatar(
                                                    ownerAccount?.avatarUrl,
                                                    ownerAccount?.accountName,
                                                    'w-8 h-8 rounded-full text-xs',
                                                    isIgConv ? 'bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888]' : 'bg-[#1877F2]',
                                                )}
                                                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-white rounded-full flex items-center justify-center border border-gray-100 shadow-sm">
                                                    {isIgConv ? IG_ICON : FB_ICON}
                                                </span>
                                            </div>
                                            <textarea
                                                value={msgText}
                                                onChange={e => setMsgText(e.target.value)}
                                                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                                                placeholder={`Nhập phản hồi cho ${apiParticipantName(selectedConv)}...`}
                                                rows={1}
                                                className="flex-1 text-sm border border-gray-200 rounded-2xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none min-h-[40px] max-h-32"
                                                style={{ height: 'auto' }}
                                                onInput={e => {
                                                    const t = e.currentTarget;
                                                    t.style.height = 'auto';
                                                    t.style.height = Math.min(t.scrollHeight, 128) + 'px';
                                                }}
                                            />
                                            <button className="p-2 text-gray-400 hover:text-yellow-500 transition-colors shrink-0">
                                                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="10" /><path d="M8 13s1.5 2 4 2 4-2 4-2" /><line x1="9" y1="9" x2="9.01" y2="9" /><line x1="15" y1="9" x2="15.01" y2="9" /></svg>
                                            </button>
                                            {msgText.trim() ? (
                                                <button
                                                    disabled={sendingMsg}
                                                    onClick={sendMessage}
                                                    className={`p-2 text-white rounded-xl flex items-center justify-center disabled:opacity-50 transition-colors shrink-0 ${isIgConv ? 'bg-gradient-to-r from-pink-500 to-purple-600 hover:opacity-90' : 'bg-blue-600 hover:bg-blue-700'}`}
                                                    title="Gửi tin nhắn"
                                                >
                                                    {sendingMsg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                                </button>
                                            ) : (
                                                <button className="p-2 text-blue-500 hover:text-blue-700 transition-colors shrink-0">
                                                    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor"><path d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14zm-7 11H5a2 2 0 01-2-2v-7a2 2 0 012-2h2v11z" /></svg>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </>
                            );
                        })()}
                    </div>

                    {/* Right: participant info panel */}
                    {selectedConv && (() => {
                        const isIgConv = selectedConv._platform === 3;
                        const ownerAccount = accountById.get(selectedConv._pageId || '');
                        const sensitive = hasSensitiveInfo(selectedConv.snippet);
                        const latestMessageAt = new Date(selectedConv.updatedTime);
                        return (
                            <div className="hidden xl:flex w-72 border-l border-gray-200 flex-col shrink-0 bg-white overflow-y-auto">
                                <div className="p-5 flex flex-col items-center text-center border-b border-gray-100">
                                    <div className="mb-3">
                                        {renderPersonAvatar(
                                            selectedConv.participantPicture || fbPicUrl(selectedConv.participantId),
                                            apiParticipantName(selectedConv),
                                            'w-16 h-16 rounded-full text-xl',
                                            isIgConv ? 'bg-gradient-to-tr from-pink-400 to-purple-500' : 'bg-gradient-to-tr from-blue-400 to-indigo-500'
                                        )}
                                    </div>
                                    <p className="text-sm font-semibold text-gray-900 leading-tight">{apiParticipantName(selectedConv)}</p>
                                    <span className={`text-[11px] mt-1 px-2 py-0.5 rounded-full ${isIgConv ? 'bg-pink-50 text-pink-600' : 'bg-blue-50 text-blue-600'}`}>
                                        {isIgConv ? 'Instagram DM' : 'Messenger'}
                                    </span>
                                </div>

                                <div className="p-4 border-b border-gray-100">
                                    <p className="text-[10px] font-semibold uppercase text-gray-400 mb-3">Tóm tắt xử lý</p>
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-gray-500">Trạng thái</span>
                                            <span className={`font-semibold ${selectedConv.unreadCount > 0 ? 'text-red-600' : 'text-green-600'}`}>
                                                {selectedConv.unreadCount > 0 ? 'Cần phản hồi' : 'Đã đọc'}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-gray-500">Tin mới</span>
                                            <span className="font-semibold text-gray-900">{selectedConv.unreadCount}</span>
                                        </div>
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-gray-500">Cập nhật</span>
                                            <span className="font-semibold text-gray-900 tabular-nums">
                                                {latestMessageAt.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })} {latestMessageAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                                            </span>
                                        </div>
                                        {sensitive && (
                                            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                                                Nội dung gần nhất có thể chứa SĐT hoặc email. Nên ưu tiên xử lý và ẩn thông tin nhạy cảm nếu cần.
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="p-4 border-b border-gray-100">
                                    <p className="text-[10px] font-semibold uppercase text-gray-400 mb-3">Trang tiếp nhận</p>
                                    <div className="flex items-center gap-3">
                                        <div className="relative shrink-0">
                                            {ownerAccount?.avatarUrl ? (
                                                <img src={ownerAccount.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover border border-gray-200" />
                                            ) : (
                                                <div className={`w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold ${isIgConv ? 'bg-pink-500' : 'bg-blue-600'}`}>
                                                    {(ownerAccount?.accountName || selectedConv._pageName || '?').charAt(0).toUpperCase()}
                                                </div>
                                            )}
                                            <span className="absolute -bottom-1 -right-1 w-4 h-4 bg-white rounded-full flex items-center justify-center border border-gray-100">
                                                {isIgConv ? IG_ICON : FB_ICON}
                                            </span>
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-gray-900 truncate">{ownerAccount?.accountName || selectedConv._pageName || 'Trang'}</p>
                                            <p className="text-[11px] text-gray-400">{isIgConv ? 'Instagram Business' : 'Facebook Page'}</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-4">
                                    <p className="text-[10px] font-semibold uppercase text-gray-400 mb-3">Thao tác nhanh</p>
                                    <div className="space-y-2">
                                        <button
                                            onClick={() => setInboxFilter('unread')}
                                            className="w-full px-3 py-2 text-xs font-semibold text-left rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700"
                                        >
                                            Xem các hội thoại chưa đọc
                                        </button>
                                        <button
                                            onClick={() => {
                                                setSelectedInboxAccount(selectedConv._pageId || null);
                                                setInboxSource(isIgConv ? 'instagram' : 'messenger');
                                            }}
                                            className="w-full px-3 py-2 text-xs font-semibold text-left rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700"
                                        >
                                            Lọc theo trang này
                                        </button>
                                        <button
                                            onClick={() => loadMessages(selectedConv)}
                                            className="w-full px-3 py-2 text-xs font-semibold text-left rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700"
                                        >
                                            Tải lại cuộc trò chuyện
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })()}
                </div>
            )}
        </div>
    );
}
