import React from 'react';
import {
    MessageCircle, Eye, EyeOff, Send, RefreshCw, ChevronLeft, ChevronRight, ChevronDown,
    FileText, PenSquare, Image, Clock, Video, Film, Radio, Tag,
    LayoutGrid, List, Tv, Share2, Download, MoreHorizontal, Calendar,
    CheckCircle2, XCircle, Loader2, Trash2, Search, ExternalLink, ThumbsUp, BarChart2,
    X, Globe
} from 'lucide-react';
import {
    swrDel, timeAgo, resolveMediaUrl, flattenComments,
} from './utils';
import { FB_ICON, IG_ICON, POST_COLUMN_DEFS } from './constants';
import { PostColumnModal } from './PostColumnModal';
import { PostDetailPanel } from './PostDetailPanel';
import { PageInsightsPanel } from './PageInsightsPanel';
import { PagesManagementPanel } from './PagesManagementPanel';
import type {
    SocialAccount, FbComment, FbConversation, SystemPost,
    FbPagePost, IgMedia, CommentThreadContext, FbPostDetailResponse,
    FbInsightHistory,
    Tab, PostFilter, PlatformFilter, ContentSubView, DateRange, ComposeContentType, InboxSource,
} from './types';

interface FacebookContentTabProps {
    // ── Accounts ───────────────────────────────────────────────────────
    fbAccounts: SocialAccount[];
    igAccounts: SocialAccount[];
    allAccounts: SocialAccount[];
    tokenAlerts: { id: string; accountName: string; platform: number }[];
    activePage: SocialAccount | null;
    selectedInboxAccounts: string[];
    selectedFbAccountIdentifiers: string[];
    allConversations: FbConversation[];

    // ── Posts ───────────────────────────────────────────────────────────
    postFilter: PostFilter;
    platformFilter: PlatformFilter;
    postSearch: string;
    postSort: { key: string; direction: 'asc' | 'desc' };
    postAccountFilter: string | null;
    postTypeFilter: 'all' | 'photo' | 'video' | 'text';
    filterMenuOpen: boolean;
    exportMenuOpen: boolean;
    dateMenuOpen: boolean;
    accountMenuOpen: boolean;

    fbPagePosts: FbPagePost[];
    fbPostsLoading: boolean;
    fbPostNextCursors: Record<string, string | null>;
    loadingMorePosts: boolean;

    systemPosts: SystemPost[];
    postsLoading: boolean;
    filteredPosts: SystemPost[];
    fbExistsMap: Record<string, boolean>;
    verifying: boolean;
    deletingPostId: string | null;
    selectedRows: Set<string>;

    columnModalOpen: boolean;
    columnSearch: string;
    visiblePostColumns: string[];
    draftPostColumns: string[];

    contentSubView: ContentSubView;
    contentSidebarCollapsed: boolean;
    contentViewLabel: Record<ContentSubView, string>;

    dateRange: DateRange;
    customDateFrom: string;
    customDateTo: string;

    // ── Comments ────────────────────────────────────────────────────────
    comments: FbComment[];
    commentsLoading: boolean;
    replyingTo: string | null;
    replyText: string;
    sendingReply: boolean;
    selectedPost: CommentThreadContext | null;
    selectedComments: Set<string>;
    bulkCommentLoading: boolean;
    commentFilter: 'all' | 'hidden' | 'visible';

    // ── Post detail ─────────────────────────────────────────────────────
    detailPost: FbPagePost | null;
    detailPage: FbPostDetailResponse['page'] | null;
    detailLoading: boolean;
    detailNewComment: string;
    detailCommenting: boolean;
    detailLiking: boolean;
    detailFromCache: boolean;
    detailCacheError: string | null;

    insightHistory: FbInsightHistory[];
    insightHistoryLoading: boolean;
    pageInsights: Record<string, unknown>[];
    pageInsightsLoading: boolean;

    igMedia: IgMedia[];
    igMediaLoading: boolean;

    // ── Asset modal ─────────────────────────────────────────────────────
    assetModalOpen: boolean;
    assetSaving: boolean;
    editingAsset: SystemPost | null;
    assetForm: { title: string; content: string; tags: string; linkUrl: string; featuredImageUrl: string };

    // ── Compose ─────────────────────────────────────────────────────────
    composeContentType: ComposeContentType;
    composeMenuOpen: boolean;

    // ── Setters ─────────────────────────────────────────────────────────
    setPostFilter: React.Dispatch<React.SetStateAction<PostFilter>>;
    setPostSearch: React.Dispatch<React.SetStateAction<string>>;
    setPostSort: React.Dispatch<React.SetStateAction<{ key: string; direction: 'asc' | 'desc' }>>;
    setPostAccountFilter: React.Dispatch<React.SetStateAction<string | null>>;
    setPostTypeFilter: React.Dispatch<React.SetStateAction<'all' | 'photo' | 'video' | 'text'>>;
    setFilterMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
    setExportMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
    setDateMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
    setAccountMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
    setColumnModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    setColumnSearch: React.Dispatch<React.SetStateAction<string>>;
    setVisiblePostColumns: React.Dispatch<React.SetStateAction<string[]>>;
    setDraftPostColumns: React.Dispatch<React.SetStateAction<string[]>>;
    setSelectedRows: React.Dispatch<React.SetStateAction<Set<string>>>;
    setContentSubView: React.Dispatch<React.SetStateAction<ContentSubView>>;
    setContentSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
    setDateRange: React.Dispatch<React.SetStateAction<DateRange>>;
    setCustomDateFrom: React.Dispatch<React.SetStateAction<string>>;
    setCustomDateTo: React.Dispatch<React.SetStateAction<string>>;
    setSelectedComments: React.Dispatch<React.SetStateAction<Set<string>>>;
    setBulkCommentLoading: React.Dispatch<React.SetStateAction<boolean>>;
    setCommentFilter: React.Dispatch<React.SetStateAction<'all' | 'hidden' | 'visible'>>;
    setReplyingTo: React.Dispatch<React.SetStateAction<string | null>>;
    setReplyText: React.Dispatch<React.SetStateAction<string>>;
    setSelectedPost: React.Dispatch<React.SetStateAction<CommentThreadContext | null>>;
    setDetailNewComment: React.Dispatch<React.SetStateAction<string>>;
    setComposeMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
    setAssetForm: React.Dispatch<React.SetStateAction<{ title: string; content: string; tags: string; linkUrl: string; featuredImageUrl: string }>>;
    setTab: (tab: Tab) => void;
    setInboxSource: React.Dispatch<React.SetStateAction<InboxSource>>;
    setSelectedInboxAccount: (v: string | null | ((c: string | null) => string | null)) => void;
    applyUnifiedAccountSelection: (ids: string[]) => void;

    // ── Functions ────────────────────────────────────────────────────────
    loadFbPagePosts: () => Promise<void>;
    loadSystemPosts: () => Promise<void>;
    loadMoreFbPosts: () => Promise<void>;
    loadComments: (thread: CommentThreadContext | SystemPost | FbPagePost) => Promise<void>;
    loadIgMedia: () => Promise<void>;
    loadPageInsights: () => Promise<void>;
    openAssetModal: (view: ContentSubView, item?: SystemPost) => void;
    openComposer: (type: ComposeContentType) => void;
    deleteAsset: (item: SystemPost) => Promise<void>;
    duplicateAsset: (item: SystemPost) => Promise<void>;
    deleteFromSocialTarget: (post: SystemPost, platform: 1 | 3) => Promise<void>;
    deletePublishedFromFacebook: (post: FbPagePost) => Promise<void>;
    hideComment: (id: string, hide: boolean) => Promise<void>;
    deleteComment: (id: string) => Promise<void>;
    replyComment: (id: string) => Promise<void>;
    hideSensitiveComments: () => Promise<void>;
    bulkHideComments: (hide: boolean) => Promise<void>;
    bulkDeleteComments: () => Promise<void>;
    commentOnDetailPost: () => Promise<void>;
    openPostDetail: (post: FbPagePost) => Promise<void>;
    closePostDetail: () => void;
    getFallbackImageForFbPost: (post: FbPagePost) => string | undefined;
    saveAsset: () => Promise<void>;
    likeDetailPost: () => Promise<void>;
    exportPostsCSV: () => Promise<void>;
    loadingGuardRef: { current: Record<string, boolean> };
}

export function FacebookContentTab({
    fbAccounts, igAccounts, allAccounts,
    tokenAlerts, selectedInboxAccounts, selectedFbAccountIdentifiers, allConversations,
    postFilter, platformFilter, postSearch, postSort, postAccountFilter, postTypeFilter,
    filterMenuOpen, exportMenuOpen, dateMenuOpen, accountMenuOpen,
    fbPagePosts, fbPostsLoading, fbPostNextCursors, loadingMorePosts,
    systemPosts, postsLoading, filteredPosts, fbExistsMap, verifying, deletingPostId, selectedRows,
    columnModalOpen, columnSearch, visiblePostColumns, draftPostColumns,
    contentSubView, contentSidebarCollapsed, contentViewLabel,
    dateRange, customDateFrom, customDateTo,
    comments, commentsLoading, replyingTo, replyText, sendingReply,
    selectedPost, selectedComments, bulkCommentLoading, commentFilter,
    detailPost, detailPage, detailLoading, detailNewComment, detailCommenting, detailLiking,
    detailFromCache, detailCacheError,
    insightHistory, insightHistoryLoading, pageInsights, pageInsightsLoading,
    igMedia, igMediaLoading,
    composeMenuOpen,
    setPostFilter, setPostSearch, setPostSort, setPostAccountFilter, setPostTypeFilter,
    setFilterMenuOpen, setExportMenuOpen, setDateMenuOpen, setAccountMenuOpen,
    setColumnModalOpen, setColumnSearch, setVisiblePostColumns, setDraftPostColumns,
    setSelectedRows, setContentSubView, setContentSidebarCollapsed,
    setDateRange, setCustomDateFrom, setCustomDateTo,
    setSelectedComments, setCommentFilter,
    setReplyingTo, setReplyText, setSelectedPost, setDetailNewComment,
    setComposeMenuOpen,
    setTab, setInboxSource, setSelectedInboxAccount, applyUnifiedAccountSelection,
    loadFbPagePosts, loadSystemPosts, loadMoreFbPosts, loadComments, loadIgMedia, loadPageInsights,
    openAssetModal, openComposer, deleteAsset, duplicateAsset,
    deleteFromSocialTarget, deletePublishedFromFacebook,
    hideComment, deleteComment, replyComment, hideSensitiveComments,
    bulkHideComments, bulkDeleteComments, commentOnDetailPost,
    openPostDetail, closePostDetail, getFallbackImageForFbPost,
    likeDetailPost, exportPostsCSV, loadingGuardRef,
}: FacebookContentTabProps) {

                    // ── helpers ──────────────────────────────────────────
                    const dateRangeLabel: Partial<Record<DateRange, string>> = {
                        '7days': '7 ngày qua', '28days': '28 ngày qua',
                        '90days': '90 ngày qua', 'all': 'Tất cả thời gian'
                    };

                    const exportCsv = () => {
                        let rows: string[][];
                        if (postFilter === 'published') {
                            rows = [
                                ['ID', 'Nội dung', 'Ngày đăng', 'Trạng thái', 'Cảm xúc', 'Bình luận', 'Chia sẻ', 'Tương tác', 'Tiếp cận', 'Lượt xem', 'Xem video', 'Theo dõi', 'Lượt lưu', 'Click liên kết', 'Thời gian xem', 'TB xem video', 'Xem ≥3 giây', 'Thu nhập', 'Link'],
                                ...displayedFbPosts.map(p => [
                                    p.id, (p.message || p.story || '').replace(/,/g, ';'),
                                    new Date(p.createdTime).toLocaleString('vi-VN'), 'Đã đăng',
                                    (p.reactions ?? p.likeCount ?? 0).toString(), (p.commentCount ?? 0).toString(),
                                    p.shareCount.toString(), (p.engagements ?? 0).toString(),
                                    p.hasInsightsData ? p.reach.toString() : '',
                                    p.hasInsightsData ? (p.views ?? p.videoViews ?? 0).toString() : '',
                                    p.hasInsightsData ? (p.viewers ?? 0).toString() : '',
                                    p.hasInsightsData ? (p.follows ?? 0).toString() : '',
                                    p.hasInsightsData ? (p.saves ?? 0).toString() : '',
                                    p.hasInsightsData ? (p.linkClicks ?? 0).toString() : '',
                                    p.hasInsightsData ? (p.watchTime ?? 0).toString() : '',
                                    p.hasInsightsData ? (p.averageVideoWatchTime ?? 0).toString() : '',
                                    p.hasInsightsData ? (p.threeSecondVideoViews ?? 0).toString() : '',
                                    p.hasInsightsData ? (p.estimatedEarnings ?? 0).toString() : '',
                                    p.permalink || ''
                                ])
                            ];
                        } else {
                            rows = [
                                ['ID', 'Nội dung', 'Ngày tạo', 'Trạng thái'],
                                ...sortedFilteredPosts.map(p => [
                                    p.id, (p.content || '').replace(/,/g, ';'),
                                    getSystemPostDate(p) ? new Date(getSystemPostDate(p)).toLocaleString('vi-VN') : '', p.status.toString()
                                ])
                            ];
                        }
                        const csv = '﻿' + rows.map(r => r.join(',')).join('\n');
                        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url; a.download = 'posts.csv'; a.click();
                        URL.revokeObjectURL(url);
                    };

                    const getMetricValue = (post: FbPagePost, key: string) => {
                        switch (key) {
                            case 'createdTime': return new Date(post.createdTime).getTime();
                            case 'reach': return post.reach || 0;
                            case 'views': return post.views ?? post.videoViews ?? 0;
                            case 'viewers': return post.viewers || 0;
                            case 'follows': return post.follows || 0;
                            case 'engagements': {
                                const eng = post.engagements || 0;
                                const react = post.reactions ?? post.likeCount ?? 0;
                                return eng > 0 ? eng : react + (post.commentCount ?? 0) + (post.shareCount ?? 0);
                            }
                            case 'reactions': return post.reactions ?? post.likeCount ?? 0;
                            case 'comments': return post.commentCount || 0;
                            case 'shares': return post.shareCount || 0;
                            case 'saves': return post.saves || 0;
                            case 'linkClicks': return post.linkClicks || 0;
                            case 'watchTime': return post.watchTime || 0;
                            case 'averageVideoWatchTime': return post.averageVideoWatchTime || 0;
                            case 'threeSecondVideoViews': return post.threeSecondVideoViews || 0;
                            case 'estimatedEarnings': return post.estimatedEarnings || 0;
                            default: return 0;
                        }
                    };

                    const togglePostSort = (key: string) => {
                        setPostSort(prev => prev.key === key
                            ? { key, direction: prev.direction === 'desc' ? 'asc' : 'desc' }
                            : { key, direction: 'desc' });
                    };

                    // filtered fb page posts
                    const displayedFbPosts = fbPagePosts.filter(p => {
                        const displayImage = p.fullPicture || getFallbackImageForFbPost(p);
                        if (platformFilter === 'instagram') return false;
                        if (selectedInboxAccounts.length > 0 && selectedFbAccountIdentifiers.length === 0) return false;
                        if (postAccountFilter && p._pageAccountIdentifier !== postAccountFilter) return false;
                        if (!postAccountFilter && selectedFbAccountIdentifiers.length > 0 && !selectedFbAccountIdentifiers.includes(p._pageAccountIdentifier || '')) return false;
                        if (postTypeFilter === 'photo' && !displayImage) return false;
                        if (postTypeFilter === 'video' && p.videoViews === 0 && !p.story?.includes('video')) return false;
                        if (postTypeFilter === 'text' && displayImage) return false;
                        if (postSearch) {
                            const q = postSearch.toLowerCase();
                            if (!(p.message || '').toLowerCase().includes(q) && !(p.story || '').toLowerCase().includes(q)) return false;
                        }
                        return true;
                    }).sort((a, b) => {
                        const delta = getMetricValue(a, postSort.key) - getMetricValue(b, postSort.key);
                        return postSort.direction === 'asc' ? delta : -delta;
                    });

                    const getSystemPostDate = (post: SystemPost) =>
                        post.displayStartUtc
                        || post.createdAtUtc
                        || post.createdAt
                        || post.updatedAtUtc
                        || post.updatedAt
                        || post.targets?.find(t => t.processedAtUtc || t.scheduledTimeUtc)?.processedAtUtc
                        || post.targets?.find(t => t.processedAtUtc || t.scheduledTimeUtc)?.scheduledTimeUtc
                        || '';

                    const getSystemPostTime = (post: SystemPost) => {
                        const date = getSystemPostDate(post);
                        const time = date ? new Date(date).getTime() : 0;
                        return Number.isFinite(time) ? time : 0;
                    };

                    const sortedFilteredPosts = [...filteredPosts].sort((a, b) => {
                        const delta = getSystemPostTime(a) - getSystemPostTime(b);
                        return postSort.direction === 'asc' ? delta : -delta;
                    });

                    const matchesFbPostId = (post: FbPagePost, publishedPostId?: string) => {
                        if (!publishedPostId) return false;
                        if (post.id === publishedPostId) return true;
                        const normalizedId = publishedPostId.includes('_')
                            ? publishedPostId.split('_').pop()
                            : publishedPostId;
                        if (normalizedId && post.id === normalizedId) return true;
                        return !!post.permalink && (
                            post.permalink.includes(publishedPostId) ||
                            (!!normalizedId && post.permalink.includes(normalizedId))
                        );
                    };

                    // In "Tất cả" view, show all FB page posts (with insights) in the FB section.
                    // System posts whose FB counterpart exists are deduplicated below (excluded from systemRowsForAll).
                    const fbRowsForAll = displayedFbPosts;
                    const systemRowsForAll = postFilter === 'all'
                        ? sortedFilteredPosts.filter(post => {
                            const publishedFbTargets = (post.targets || []).filter(t => t.platform === 1 && t.status === 2 && t.publishedPostId);
                            if (publishedFbTargets.length === 0) return true;
                            return !publishedFbTargets.some(t => displayedFbPosts.some(fb => matchesFbPostId(fb, t.publishedPostId)));
                        })
                        : sortedFilteredPosts;

                    const allFbSelected = displayedFbPosts.length > 0 && displayedFbPosts.every(p => selectedRows.has(p.id));
                    const allSysSelected = systemRowsForAll.length > 0 && systemRowsForAll.every(p => selectedRows.has(p.id));
                    const allMixedRows = postFilter === 'all' ? [...fbRowsForAll.map(p => p.id), ...systemRowsForAll.map(p => p.id)] : [];
                    const allMixedSelected = allMixedRows.length > 0 && allMixedRows.every(id => selectedRows.has(id));
                    const toggleRow = (id: string) => setSelectedRows(prev => {
                        const next = new Set(prev);
                        next.has(id) ? next.delete(id) : next.add(id);
                        return next;
                    });
                    const toggleAllFb = () => setSelectedRows(allFbSelected ? new Set() : new Set(displayedFbPosts.map(p => p.id)));
                    const toggleAllSys = () => setSelectedRows(allSysSelected ? new Set() : new Set(sortedFilteredPosts.map(p => p.id)));
                    const toggleAllMixed = () => setSelectedRows(allMixedSelected ? new Set() : new Set(allMixedRows));

                    const getEffectiveSystemStatus = (post: SystemPost) => {
                        const statuses = (post.targets || []).map(t => {
                            const publishedPostId = t.publishedPostId;
                            return (t.platform === 1 || t.platform === 3) && t.status === 2 && publishedPostId && fbExistsMap[publishedPostId] === false ? 4 : t.status;
                        });
                        if (statuses.includes(3)) return 3;
                        if (statuses.includes(1)) return 1;
                        if (statuses.includes(2)) return 2;
                        if (statuses.includes(4)) return 4;
                        return 0;
                    };

                    const countSystemByStatus = (status: number) =>
                        systemPosts.filter(post => getEffectiveSystemStatus(post) === status).length;

                    const selectedPostTypeLabel = ({
                        all: 'Tất cả loại',
                        photo: 'Ảnh',
                        video: 'Video',
                        text: 'Văn bản',
                    } as const)[postTypeFilter];

                    const activeAccountName = postAccountFilter
                        ? fbAccounts.find(a => a.accountIdentifier === postAccountFilter)?.accountName
                        : selectedInboxAccounts.length > 0
                            ? `${selectedInboxAccounts.length} tài khoản`
                            : 'Tất cả trang';

                    const contentTotals = {
                        published: displayedFbPosts.length,
                        scheduled: countSystemByStatus(1),
                        drafts: countSystemByStatus(0),
                        failed: countSystemByStatus(3),
                        deleted: countSystemByStatus(4),
                        withInsights: displayedFbPosts.filter(p => p.hasInsightsData).length,
                        missingInsights: displayedFbPosts.filter(p => !p.hasInsightsData).length,
                        withMedia: displayedFbPosts.filter(p => p.fullPicture || getFallbackImageForFbPost(p)).length,
                        videos: displayedFbPosts.filter(p => p.videoViews > 0 || (p.story || '').toLowerCase().includes('video')).length,
                        comments: displayedFbPosts.reduce((sum, p) => sum + (p.commentCount || 0), 0),
                        reach: displayedFbPosts.reduce((sum, p) => sum + (p.hasInsightsData ? (p.reach || 0) : 0), 0),
                        engagement: displayedFbPosts.reduce((sum, p) => {
                            const reactions = p.reactions ?? p.likeCount ?? 0;
                            return sum + ((p.engagements || 0) || reactions + (p.commentCount || 0) + (p.shareCount || 0));
                        }, 0),
                    };

                    const statusTabs = [
                        { key: 'all' as PostFilter, label: 'Tất cả', count: contentTotals.published + systemPosts.length },
                        { key: 'published' as PostFilter, label: 'Đã đăng', count: contentTotals.published },
                        { key: 'scheduled' as PostFilter, label: 'Lên lịch', count: contentTotals.scheduled },
                        { key: 'pending' as PostFilter, label: 'Bản nháp', count: contentTotals.drafts },
                        { key: 'failed' as PostFilter, label: 'Lỗi', count: contentTotals.failed },
                        { key: 'deleted' as PostFilter, label: 'Đã xóa', count: contentTotals.deleted },
                    ];

                    // sidebar items
                    const sidebarSections = [
                        {
                            title: 'Nội dung',
                            items: [
                                { key: 'posts' as ContentSubView, label: 'Bài viết và thước phim', icon: <FileText className="w-4 h-4" /> },
                                { key: 'stories' as ContentSubView, label: 'Tin', icon: <Radio className="w-4 h-4" /> },
                                { key: 'ab_test' as ContentSubView, label: 'Thử nghiệm A/B', icon: <BarChart2 className="w-4 h-4" /> },
                                { key: 'grid' as ContentSubView, label: 'Bảng feed và lưới', icon: <LayoutGrid className="w-4 h-4" /> },
                                { key: 'reminders' as ContentSubView, label: 'Lượt nhắc và thẻ', icon: <Tag className="w-4 h-4" /> },
                                { key: 'reels' as ContentSubView, label: 'Clip', icon: <Film className="w-4 h-4" /> },
                            ]
                        },
                        {
                            title: 'Phân tích',
                            items: [
                                { key: 'insights' as ContentSubView, label: 'Insights trang', icon: <BarChart2 className="w-4 h-4" /> },
                            ]
                        },
                        {
                            title: 'Bộ sưu tập',
                            items: [
                                { key: 'playlists' as ContentSubView, label: 'Danh sách phát', icon: <List className="w-4 h-4" /> },
                                { key: 'series' as ContentSubView, label: 'Loạt nội dung', icon: <Tv className="w-4 h-4" /> },
                            ]
                        },
                        {
                            title: 'Tài sản nội dung',
                            items: [
                                { key: 'crosspost' as ContentSubView, label: 'Video bạn có thể đăng chéo', icon: <Share2 className="w-4 h-4" /> },
                            ]
                        },
                        {
                            title: 'Trang của tôi',
                            items: [
                                { key: 'pages' as ContentSubView, label: 'Quản lý trang', icon: <Globe className="w-4 h-4" /> },
                            ]
                        }
                    ];

                    // post status icon for table
                    const postStatusIcon = (eff: number) => ({
                        0: <span className="inline-flex items-center gap-1 text-yellow-600 text-xs"><Clock className="w-3.5 h-3.5" />Chờ đăng</span>,
                        1: <span className="inline-flex items-center gap-1 text-blue-600 text-xs"><Loader2 className="w-3.5 h-3.5 animate-spin" />Lên lịch</span>,
                        2: <span className="inline-flex items-center gap-1 text-green-600 text-xs"><CheckCircle2 className="w-3.5 h-3.5" />Đã đăng</span>,
                        3: <span className="inline-flex items-center gap-1 text-red-500 text-xs"><XCircle className="w-3.5 h-3.5" />Lỗi</span>,
                        4: <span className="inline-flex items-center gap-1 text-gray-400 text-xs"><EyeOff className="w-3.5 h-3.5" />Đã xóa</span>,
                    }[eff] ?? <span className="text-xs text-gray-400">—</span>);

                    const fmtDate = (d: string) => {
                        const dt = new Date(d);
                        if (!d || Number.isNaN(dt.getTime())) return '—';
                        return dt.toLocaleDateString('vi-VN', { day: 'numeric', month: 'short' }) + ' ' +
                               dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
                    };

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
                    const visiblePostColumnSet = new Set(visiblePostColumns);
                    const visibleMetricColumns = POST_COLUMN_DEFS.filter(c => !['title', 'createdTime', 'status'].includes(c.key) && visiblePostColumnSet.has(c.key));
                    const tableMinWidth = postFilter === 'published'
                        ? 8 * 16 + (visiblePostColumnSet.has('title') ? 440 : 0) + (visiblePostColumnSet.has('createdTime') ? 144 : 0) + (visiblePostColumnSet.has('status') ? 128 : 0) + visibleMetricColumns.length * 128
                        : 700 + (postFilter === 'all' ? visibleMetricColumns.length * 128 : 0);
                    const tableScrollWidth = postFilter === 'published' || postFilter === 'all'
                        ? Math.max(960, tableMinWidth)
                        : 760;
                    const metricHeader = (key: string, label: string, title?: string) => (
                        <button key={key} title={title || label} onClick={() => togglePostSort(key)}
                            className={`w-32 h-16 shrink-0 px-2 text-xs font-semibold uppercase tracking-wide leading-snug flex items-center justify-center gap-1 text-center border-l border-gray-100 transition-colors hover:bg-gray-100 ${postSort.key === key ? 'text-blue-700 bg-blue-50/70' : 'text-gray-600'}`}>
                            <span className="max-w-[104px]">{label}</span>
                            <span className="flex flex-col leading-none text-[10px]">
                                <span className={postSort.key === key && postSort.direction === 'asc' ? 'text-blue-700' : 'text-gray-400'}>▲</span>
                                <span className={postSort.key === key && postSort.direction === 'desc' ? 'text-blue-700' : 'text-gray-400'}>▼</span>
                            </span>
                        </button>
                    );
                    const metricValueForPost = (post: FbPagePost, key: string) => {
                        switch (key) {
                            case 'views': return fmtNum(post.views ?? post.videoViews);
                            case 'comments': return fmtNum(post.commentCount ?? 0);
                            case 'shares': return fmtNum(post.shareCount ?? 0);
                            case 'reactions': return fmtNum(post.reactions ?? post.likeCount ?? 0);
                            case 'engagements': {
                                const eng = post.engagements || 0;
                                const react = post.reactions ?? post.likeCount ?? 0;
                                return fmtNum(eng > 0 ? eng : react + (post.commentCount ?? 0) + (post.shareCount ?? 0));
                            }
                            case 'watchTime': return fmtDuration(post.watchTime);
                            case 'averageVideoWatchTime': return fmtDuration(post.averageVideoWatchTime);
                            case 'estimatedEarnings': return fmtMoney(post.estimatedEarnings);
                            default: return fmtNum(getMetricValue(post, key));
                        }
                    };
                    const openColumnModal = () => {
                        setDraftPostColumns(visiblePostColumns);
                        setColumnSearch('');
                        setColumnModalOpen(true);
                    };
                    const contentAssets = (type: string) => systemPosts.filter(p => (p.contentType || 'post') === type);
                    const assetStatus = (item: SystemPost) => {
                        const statuses = (item.targets || []).map(t => t.status);
                        if (statuses.includes(2)) return { label: 'Đã đăng', cls: 'bg-green-50 text-green-700 border-green-200' };
                        if (statuses.includes(1) || statuses.includes(0)) return { label: item.targets?.length ? 'Chờ xử lý' : 'Bản nháp', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
                        if (statuses.includes(3)) return { label: 'Lỗi', cls: 'bg-red-50 text-red-600 border-red-200' };
                        return { label: 'Bản nháp', cls: 'bg-gray-50 text-gray-600 border-gray-200' };
                    };
                    const assetRow = (item: SystemPost, view: ContentSubView) => {
                        const st = assetStatus(item);
                        return (
                            <div key={item.id} className="grid grid-cols-[minmax(260px,1fr)_140px_150px_180px] items-center gap-4 px-4 py-3 border-b border-gray-100 hover:bg-gray-50">
                                <div className="flex items-center gap-3 min-w-0">
                                    {item.featuredImageUrl ? (
                                        <img src={resolveMediaUrl(item.featuredImageUrl)} alt="" className="w-12 h-12 rounded-md object-cover border border-gray-200" />
                                    ) : (
                                        <div className="w-12 h-12 rounded-md bg-gray-100 flex items-center justify-center border border-gray-200">
                                            {view === 'playlists' ? <List className="w-5 h-5 text-gray-400" /> : view === 'series' ? <Tv className="w-5 h-5 text-gray-400" /> : <FileText className="w-5 h-5 text-gray-400" />}
                                        </div>
                                    )}
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{item.title || item.content || contentViewLabel[view]}</p>
                                        <p className="text-xs text-gray-500 truncate">{item.content || 'Chưa có mô tả'}</p>
                                        {item.tags && <p className="text-[11px] text-blue-600 truncate mt-0.5">{item.tags}</p>}
                                    </div>
                                </div>
                                <span className={`justify-self-start px-2 py-1 border rounded-md text-xs font-medium ${st.cls}`}>{st.label}</span>
                                <span className="text-xs text-gray-500 tabular-nums">{new Date(item.createdAtUtc).toLocaleString('vi-VN')}</span>
                                <div className="flex items-center justify-end gap-1">
                                    <button onClick={() => openAssetModal(view, item)} className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-md hover:bg-gray-50">Sửa</button>
                                    <button onClick={() => duplicateAsset(item)} className="px-2.5 py-1.5 text-xs border border-gray-300 rounded-md hover:bg-gray-50">Nhân bản</button>
                                    <button onClick={() => deleteAsset(item)} className="p-1.5 text-red-500 border border-red-100 rounded-md hover:bg-red-50" title="Xóa"><Trash2 className="w-3.5 h-3.5" /></button>
                                </div>
                            </div>
                        );
                    };

                    const emptyAction = (view: ContentSubView, icon: React.ReactNode, title: string, text: string) => (
                        <div className="flex-1 flex flex-col items-center justify-center text-center py-24">
                            <div className="w-28 h-28 rounded-full bg-gray-100 flex items-center justify-center text-gray-300 mb-5">{icon}</div>
                            <h3 className="text-lg font-bold text-gray-900">{title}</h3>
                            <p className="text-sm text-gray-500 mt-1">{text}</p>
                            <button onClick={() => openAssetModal(view)} className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-md hover:bg-blue-700">
                                <PenSquare className="w-4 h-4" /> Tạo {contentViewLabel[view].toLowerCase()}
                            </button>
                        </div>
                    );

                    const assetTable = (view: ContentSubView, type: string, headline: string, description: string) => {
                        const items = contentAssets(type);
                        return (
                            <div className="flex-1 overflow-auto bg-white">
                                <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
                                    <div>
                                        <h3 className="text-lg font-bold text-gray-900">{headline}</h3>
                                        <p className="text-sm text-gray-500">{description}</p>
                                    </div>
                                    <button onClick={() => openAssetModal(view)} className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-md hover:bg-blue-700 flex items-center gap-2">
                                        <PenSquare className="w-4 h-4" /> Tạo mới
                                    </button>
                                </div>
                                {items.length === 0 ? emptyAction(view, <FileText className="w-12 h-12" />, `Không có ${contentViewLabel[view].toLowerCase()} nào`, 'Tạo dữ liệu để lưu vào database và quản lý trong XPost.')
                                    : (
                                        <div className="min-w-[900px]">
                                            <div className="grid grid-cols-[minmax(260px,1fr)_140px_150px_180px] gap-4 px-4 py-2 bg-gray-50 border-b border-gray-200 text-xs font-semibold uppercase text-gray-500">
                                                <span>Nội dung</span><span>Trạng thái</span><span>Ngày tạo</span><span className="text-right">Thao tác</span>
                                            </div>
                                            {items.map(item => assetRow(item, view))}
                                        </div>
                                    )}
                            </div>
                        );
                    };

                    const renderStories = () => {
                        const stories = contentAssets('story');
                        return (
                            <div className="flex-1 overflow-auto bg-white">
                                <div className="m-4 border border-gray-200 rounded-md bg-white">
                                    <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            {IG_ICON}<h3 className="font-bold text-gray-900">Tin nổi bật trên Instagram và Facebook</h3>
                                        </div>
                                        <button onClick={() => openComposer('story')} className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700">Tạo tin</button>
                                    </div>
                                    <div className="p-4 flex gap-4 overflow-x-auto">
                                        <button onClick={() => openComposer('story')} className="w-28 shrink-0 flex flex-col items-center gap-2">
                                            <span className="w-20 h-20 rounded-full border border-gray-300 flex items-center justify-center text-3xl text-gray-600">+</span>
                                            <span className="text-sm">Mới</span>
                                        </button>
                                        {stories.map(story => (
                                            <div key={story.id} className="w-32 shrink-0">
                                                <div className="aspect-[9/16] rounded-lg overflow-hidden border border-gray-200 bg-gray-100">
                                                    {story.featuredImageUrl ? <img src={resolveMediaUrl(story.featuredImageUrl)} className="w-full h-full object-cover" alt="" /> : <div className="h-full flex items-center justify-center text-gray-400"><Radio className="w-8 h-8" /></div>}
                                                </div>
                                                <p className="mt-2 text-xs font-medium text-gray-800 truncate">{story.title || story.content}</p>
                                                <div className="mt-1 flex gap-1">
                                                    <button onClick={() => openAssetModal('stories', story)} className="text-xs text-blue-600">Sửa</button>
                                                    <button onClick={() => deleteAsset(story)} className="text-xs text-red-500">Xóa</button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                {assetTable('stories', 'story', 'Quản lý tin', 'Danh sách tin đã soạn, đã lên lịch và bản nháp trong database.')}
                            </div>
                        );
                    };

                    const renderGrid = () => {
                        const fbLatest = displayedFbPosts.slice(0, 12);
                        const igLatest = igMedia.slice(0, 12);
                        return (
                            <div className="flex-1 overflow-auto bg-[#eef6ff]">
                                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 p-4 min-h-full">
                                    <section className="bg-white border border-gray-200 rounded-md overflow-hidden">
                                        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                {fbAccounts[0]?.avatarUrl && <img src={fbAccounts[0].avatarUrl} className="w-10 h-10 rounded-full object-cover" alt="" />}
                                                <div><h3 className="font-bold text-gray-900">{fbAccounts[0]?.accountName || 'Facebook Page'}</h3><p className="text-xs text-gray-500">Trang Facebook</p></div>
                                            </div>
                                            <button onClick={() => { swrDel('fbPosts_'); loadingGuardRef.current['fbPagePosts'] = false; loadFbPagePosts(); }} className="p-2 border border-gray-200 rounded-md text-gray-500 hover:bg-gray-50"><RefreshCw className={`w-4 h-4 ${fbPostsLoading ? 'animate-spin' : ''}`} /></button>
                                        </div>
                                        <div className="p-4 space-y-4">
                                            {fbLatest.length === 0 ? <div className="py-20 text-center text-gray-500">Chưa có bài viết Facebook</div> : fbLatest.map(post => (
                                                <article key={post.id} className="border border-gray-200 rounded-lg overflow-hidden">
                                                    <div className="p-3 flex items-center gap-2"><span>{FB_ICON}</span><span className="font-semibold text-sm">{post._pageName}</span><span className="text-xs text-gray-400">{timeAgo(post.createdTime)}</span></div>
                                                    <p className="px-3 pb-3 text-sm text-gray-800">{post.message || post.story}</p>
                                                    {post.fullPicture && <img src={post.fullPicture} className="w-full max-h-[420px] object-cover" alt="" />}
                                                    <div className="px-3 py-2 border-t border-gray-100 flex gap-5 text-sm text-gray-500"><span>👍 {fmtNum(post.reactions ?? post.likeCount)}</span><span>💬 {fmtNum(post.commentCount)}</span><span>↗ {fmtNum(post.shareCount)}</span></div>
                                                </article>
                                            ))}
                                        </div>
                                    </section>
                                    <section className="bg-white border border-gray-200 rounded-md overflow-hidden">
                                        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                                {igAccounts[0]?.avatarUrl ? <img src={igAccounts[0].avatarUrl} className="w-10 h-10 rounded-full object-cover" alt="" /> : <div className="w-10 h-10 rounded-full bg-gray-200" />}
                                                <div><h3 className="font-bold text-gray-900">{igAccounts[0]?.accountName || 'Instagram'}</h3><p className="text-xs text-gray-500">Tài khoản Instagram</p></div>
                                            </div>
                                            <button onClick={() => { swrDel('igMedia_'); loadingGuardRef.current['igMedia'] = false; loadIgMedia(); }} className="p-2 border border-gray-200 rounded-md text-gray-500 hover:bg-gray-50"><RefreshCw className={`w-4 h-4 ${igMediaLoading ? 'animate-spin' : ''}`} /></button>
                                        </div>
                                        <div className="px-4 pt-3 flex gap-3 border-b border-gray-100">
                                            <button className="px-3 py-2 bg-blue-50 text-blue-700 text-sm font-semibold rounded-t-md">Bảng feed</button>
                                            <button className="px-3 py-2 text-gray-600 text-sm">Lưới</button>
                                        </div>
                                        {igLatest.length === 0 ? (
                                            <div className="py-28 text-center text-gray-500">
                                                <Image className="w-16 h-16 mx-auto text-gray-200 mb-3" />
                                                <h3 className="font-bold text-gray-900">Chưa đăng bài viết nào lên Instagram</h3>
                                                <button onClick={() => openComposer('post')} className="mt-4 px-4 py-2 bg-blue-600 text-white text-sm rounded-md">Tạo bài viết</button>
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-3 gap-1 p-4">
                                                {igLatest.map(item => (
                                                    <a key={item.id} href={item.permalink} target="_blank" rel="noreferrer" className="aspect-square bg-gray-100 overflow-hidden relative group">
                                                        {item.mediaType?.toUpperCase().includes('VIDEO') ? <video src={item.mediaUrl} poster={item.thumbnailUrl} className="w-full h-full object-cover" /> : <img src={item.mediaUrl || item.thumbnailUrl} className="w-full h-full object-cover" alt="" />}
                                                        <span className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors" />
                                                    </a>
                                                ))}
                                            </div>
                                        )}
                                    </section>
                                </div>
                            </div>
                        );
                    };

                    const renderReels = () => {
                        const fbVideos = displayedFbPosts.filter(p => p.videoViews > 0 || (p.story || '').toLowerCase().includes('video'));
                        const igVideos = igMedia.filter(m => m.mediaType?.toUpperCase().includes('VIDEO') || m.mediaType?.toUpperCase().includes('REELS'));
                        const localReels = contentAssets('reel').concat(contentAssets('bulk_reel'), contentAssets('crosspost_reel'));
                        return (
                            <div className="flex-1 overflow-auto bg-white p-4">
                                <div className="flex items-center justify-between mb-4">
                                    <div><h3 className="text-lg font-bold text-gray-900">Clip và thước phim</h3><p className="text-sm text-gray-500">Dữ liệu từ Facebook, Instagram và bản nháp XPost.</p></div>
                                    <button onClick={() => openComposer('reel')} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-md">Tạo thước phim</button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                                    {localReels.map(item => (
                                        <div key={item.id} className="border border-gray-200 rounded-lg overflow-hidden">
                                            <div className="aspect-[9/16] bg-gray-100 flex items-center justify-center">{item.featuredImageUrl ? <video src={resolveMediaUrl(item.featuredImageUrl)} className="w-full h-full object-cover" /> : <Film className="w-10 h-10 text-gray-300" />}</div>
                                            <div className="p-3"><p className="font-semibold text-sm truncate">{item.title || item.content}</p><p className="text-xs text-gray-500">Bản nháp XPost</p><div className="mt-2 flex gap-2"><button onClick={() => openAssetModal('reels', item)} className="text-xs text-blue-600">Sửa</button><button onClick={() => deleteAsset(item)} className="text-xs text-red-500">Xóa</button></div></div>
                                        </div>
                                    ))}
                                    {fbVideos.map(item => <div key={item.id} className="border border-gray-200 rounded-lg p-3"><Video className="w-8 h-8 text-blue-500 mb-2" /><p className="font-semibold text-sm line-clamp-2">{item.message || item.story || 'Facebook video'}</p><p className="text-xs text-gray-500 mt-1">{fmtNum(item.videoViews)} lượt xem · {fmtNum(item.commentCount)} bình luận</p></div>)}
                                    {igVideos.map(item => <a key={item.id} href={item.permalink} target="_blank" rel="noreferrer" className="border border-gray-200 rounded-lg overflow-hidden"><div className="aspect-[9/16] bg-gray-100">{item.mediaUrl && <video src={item.mediaUrl} poster={item.thumbnailUrl} className="w-full h-full object-cover" />}</div><div className="p-3"><p className="font-semibold text-sm line-clamp-2">{item.caption || 'Instagram reel'}</p><p className="text-xs text-gray-500">{fmtNum(item.likeCount)} thích · {fmtNum(item.commentsCount)} bình luận</p></div></a>)}
                                </div>
                            </div>
                        );
                    };

                    const renderReminders = () => {
                        const tagCounts = new Map<string, number>();
                        systemPosts.forEach(post => (post.tags || '').split(/[,\s]+/).filter(Boolean).forEach(tag => tagCounts.set(tag.replace(/^#/, ''), (tagCounts.get(tag.replace(/^#/, '')) || 0) + 1)));
                        return (
                            <div className="flex-1 overflow-auto bg-white p-5">
                                <div className="flex items-center justify-between mb-4"><div><h3 className="text-lg font-bold">Lượt nhắc và thẻ</h3><p className="text-sm text-gray-500">Quản lý hashtag, nhắc tên và nhóm nội dung.</p></div><button onClick={() => openAssetModal('reminders')} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-md">Tạo thẻ</button></div>
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
                                    {Array.from(tagCounts.entries()).slice(0, 12).map(([tag, count]) => <div key={tag} className="border border-gray-200 rounded-lg p-4"><p className="font-bold text-gray-900">#{tag}</p><p className="text-sm text-gray-500">{count} nội dung đang dùng</p></div>)}
                                    {tagCounts.size === 0 && <div className="col-span-full py-16 text-center text-gray-500">Chưa có hashtag hoặc lượt nhắc nào.</div>}
                                </div>
                                {assetTable('reminders', 'reminder', 'Bộ thẻ đã lưu', 'CRUD nhóm thẻ, ghi chú và quy tắc dùng lại khi tạo nội dung.')}
                            </div>
                        );
                    };

                    const renderCrosspost = () => {
                        const candidates = displayedFbPosts.filter(p => p.videoViews > 0 || (p.story || '').toLowerCase().includes('video'));
                        return (
                            <div className="flex-1 overflow-auto bg-white p-5">
                                <div className="flex items-center justify-between mb-4"><div><h3 className="text-lg font-bold">Video bạn có thể đăng chéo</h3><p className="text-sm text-gray-500">Chọn video Facebook hoặc bản nháp để tạo nội dung đăng chéo.</p></div><button onClick={() => openComposer('crosspost_reel')} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-md">Đăng thước phim</button></div>
                                <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                                    {candidates.map(video => <div key={video.id} className="border border-gray-200 rounded-lg p-4"><Video className="w-8 h-8 text-blue-500 mb-3" /><p className="font-semibold line-clamp-2">{video.message || video.story || 'Facebook video'}</p><p className="text-sm text-gray-500 mt-2">{fmtNum(video.videoViews)} lượt xem · {fmtNum(video.engagements)} tương tác</p>{video.permalink && <a href={video.permalink} target="_blank" rel="noreferrer" className="inline-flex mt-3 text-sm text-blue-600">Xem video</a>}</div>)}
                                    {candidates.length === 0 && emptyAction('crosspost', <Share2 className="w-12 h-12" />, 'Chưa có video đăng chéo', 'Đăng hoặc đồng bộ video Facebook để tạo đăng chéo.')}
                                </div>
                            </div>
                        );
                    };

                    const renderContentSubView = () => {
                        switch (contentSubView) {
                            case 'stories': return renderStories();
                            case 'ab_test': return assetTable('ab_test', 'ab_test', 'Thử nghiệm A/B', 'Tạo biến thể nội dung, lưu database và theo dõi trạng thái thử nghiệm.');
                            case 'grid': return renderGrid();
                            case 'reminders': return renderReminders();
                            case 'reels': return renderReels();
                            case 'playlists': return assetTable('playlists', 'playlist', 'Danh sách phát', 'Tạo, sửa, xóa và nhân bản danh sách phát nội dung video.');
                            case 'series': return assetTable('series', 'series', 'Loạt nội dung', 'Quản lý chuỗi nội dung nhiều phần và lịch sản xuất.');
                            case 'crosspost': return renderCrosspost();
                            case 'insights': return <PageInsightsPanel fbAccounts={fbAccounts} pageInsights={pageInsights} pageInsightsLoading={pageInsightsLoading} loadPageInsights={loadPageInsights} />;
                            case 'pages': return <PagesManagementPanel fbAccounts={fbAccounts} igAccounts={igAccounts} tokenAlerts={tokenAlerts} fbPagePosts={fbPagePosts} allConversations={allConversations} igMedia={igMedia} setContentSubView={setContentSubView} setTab={setTab} setInboxSource={setInboxSource} setSelectedInboxAccount={setSelectedInboxAccount} />;
                            default: return null;
                        }
                    };

                    if (detailPost) return <PostDetailPanel detailPost={detailPost} detailPage={detailPage} detailFromCache={detailFromCache} detailCacheError={detailCacheError} detailLoading={detailLoading} detailNewComment={detailNewComment} setDetailNewComment={setDetailNewComment} detailCommenting={detailCommenting} detailLiking={detailLiking} insightHistory={insightHistory} insightHistoryLoading={insightHistoryLoading} comments={comments} commentsLoading={commentsLoading} replyingTo={replyingTo} setReplyingTo={setReplyingTo} replyText={replyText} setReplyText={setReplyText} sendingReply={sendingReply} fbAccounts={fbAccounts} closePostDetail={closePostDetail} commentOnDetailPost={commentOnDetailPost} likeDetailPost={likeDetailPost} replyComment={replyComment} hideComment={hideComment} deleteComment={deleteComment} />;

                    return (
                    <div className="flex flex-col lg:flex-row items-stretch lg:items-start bg-slate-50">
                        {columnModalOpen && <PostColumnModal columnSearch={columnSearch} setColumnSearch={setColumnSearch} setColumnModalOpen={setColumnModalOpen} draftPostColumns={draftPostColumns} setDraftPostColumns={setDraftPostColumns} visiblePostColumns={visiblePostColumns} setVisiblePostColumns={setVisiblePostColumns} />}

                        {/* ── Left Sidebar ── */}
                        {!contentSidebarCollapsed && (
                            <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-gray-200 flex flex-col shrink-0">
                                {/* Stats — desktop only */}
                                <div className="hidden lg:block px-4 py-4 border-b border-gray-100 shrink-0">
                                    <p className="text-sm font-bold text-gray-900">Trung tâm nội dung</p>
                                    <p className="text-xs text-gray-500 mt-1">Quản lý đăng bài, lịch đăng, bình luận và hiệu quả nội dung.</p>
                                    <div className="grid grid-cols-2 gap-2 mt-3">
                                        <div className="rounded-lg bg-blue-50 px-3 py-2">
                                            <p className="text-base font-bold text-blue-700">{contentTotals.published}</p>
                                            <p className="text-[11px] text-blue-600">Đã đăng</p>
                                        </div>
                                        <div className="rounded-lg bg-amber-50 px-3 py-2">
                                            <p className="text-base font-bold text-amber-700">{contentTotals.scheduled + contentTotals.drafts}</p>
                                            <p className="text-[11px] text-amber-600">Cần chuẩn bị</p>
                                        </div>
                                    </div>
                                </div>
                                {/* Nav items: horizontal scroll on mobile, vertical list on desktop */}
                                <div className="flex items-center gap-1 px-2 py-2 overflow-x-auto lg:block lg:px-0 lg:py-0">
                                    {sidebarSections.map(sec => (
                                        <div key={sec.title} className="flex items-center gap-1 shrink-0 lg:shrink lg:px-3 lg:pt-4 lg:pb-0 lg:block">
                                            <p className="hidden lg:block text-[10px] font-semibold text-gray-400 uppercase px-2 mb-1">{sec.title}</p>
                                            {sec.items.map(item => (
                                                <button key={item.key} onClick={() => setContentSubView(item.key)}
                                                    className={`flex items-center gap-2 shrink-0 lg:shrink-0 px-3 py-2 lg:py-2 rounded-lg text-sm lg:w-full lg:mb-0.5 transition-colors whitespace-nowrap ${
                                                        contentSubView === item.key
                                                            ? 'bg-blue-600 text-white font-semibold shadow-sm'
                                                            : 'text-gray-700 hover:bg-gray-50 border border-gray-200 lg:border-transparent'
                                                    }`}>
                                                    <span className="shrink-0 opacity-80">{item.icon}</span>
                                                    <span className="text-left">{item.label}</span>
                                                </button>
                                            ))}
                                        </div>
                                    ))}
                                </div>
                                <button onClick={() => setContentSidebarCollapsed(true)}
                                    className="hidden lg:flex shrink-0 mx-3 mb-3 items-center gap-1.5 px-3 py-2 text-xs text-gray-500 hover:text-gray-700 hover:bg-gray-50 rounded-lg transition-colors border-t border-gray-100 pt-3">
                                    <ChevronLeft className="w-3.5 h-3.5" /> Thu gọn
                                </button>
                            </aside>
                        )}

                        {/* ── Main Content Area ── */}
                            <div className="flex-1 flex flex-col min-w-0 w-full">

                            {/* Page Header */}
                            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between px-4 sm:px-5 py-4 border-b border-gray-200 bg-white shrink-0">
                                <div className="flex items-center gap-3 min-w-0">
                                    {contentSidebarCollapsed && (
                                        <button onClick={() => setContentSidebarCollapsed(false)}
                                            className="p-2 hover:bg-gray-100 rounded-lg mr-1">
                                            <ChevronRight className="w-4 h-4 text-gray-500" />
                                        </button>
                                    )}
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <h2 className="text-lg font-bold text-gray-900 leading-tight">Nội dung</h2>
                                            {contentTotals.failed > 0 && (
                                                <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-600 text-[11px] font-semibold">{contentTotals.failed} lỗi</span>
                                            )}
                                        </div>
                                        <p className="text-xs text-gray-500 mt-0.5 truncate">
                                            {activeAccountName} · {selectedPostTypeLabel} · {dateRange === 'custom' ? `${customDateFrom} -> ${customDateTo}` : dateRangeLabel[dateRange]}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0 overflow-x-auto pb-1 xl:pb-0">
                                    {/* Xuất dữ liệu dropdown */}
                                    <div className="relative">
                                        <button onClick={() => setExportMenuOpen(o => !o)}
                                            className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-sm text-gray-700 rounded-md hover:bg-gray-50 transition-colors">
                                            <Download className="w-3.5 h-3.5" /> Xuất dữ liệu
                                            <ChevronDown className="w-3 h-3 text-gray-400" />
                                        </button>
                                        {exportMenuOpen && (
                                            <div className="absolute right-0 top-full mt-1 w-64 bg-white border border-gray-200 rounded-xl shadow-lg z-30 py-1">
                                                <button onClick={() => { exportCsv(); setExportMenuOpen(false); }}
                                                    className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50">
                                                    <p className="font-medium text-gray-800">Xuất dữ liệu hiện tại</p>
                                                    <p className="text-xs text-gray-400 mt-0.5">Xuất các cột đang hiển thị (client-side)</p>
                                                </button>
                                                <button onClick={() => { exportPostsCSV(); setExportMenuOpen(false); }}
                                                    className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50 border-t border-gray-50">
                                                    <p className="font-medium text-gray-800">Xuất đầy đủ từ Facebook</p>
                                                    <p className="text-xs text-gray-400 mt-0.5">CSV đầy đủ metrics từ API (server-side)</p>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    {/* Tạo thước phim */}
                                    <button onClick={() => openComposer('reel')}
                                        className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 text-sm text-gray-700 rounded-md hover:bg-gray-50 transition-colors">
                                        <Film className="w-3.5 h-3.5" /> Tạo thước phim
                                    </button>
                                    {/* Tạo bài viết (split button) */}
                                    <div className="relative flex rounded-md shadow-sm">
                                        <button onClick={() => openComposer('post')}
                                            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors">
                                            <PenSquare className="w-3.5 h-3.5" /> Tạo bài viết
                                        </button>
                                        <button onClick={() => setComposeMenuOpen(v => !v)}
                                            className="px-2 py-1.5 bg-blue-600 text-white border-l border-blue-500 hover:bg-blue-700 transition-colors rounded-r-md">
                                            <ChevronDown className="w-3.5 h-3.5" />
                                        </button>
                                        {composeMenuOpen && (
                                            <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-gray-200 rounded-lg shadow-xl z-30 py-2">
                                                {([
                                                    ['story', 'Tạo tin', <Clock className="w-4 h-4" />],
                                                    ['bulk_reel', 'Tải hàng loạt thước phim lên', <Film className="w-4 h-4" />],
                                                    ['crosspost_reel', 'Đăng thước phim trên các trang', <Share2 className="w-4 h-4" />],
                                                    ['live', 'Phát trực tiếp', <Radio className="w-4 h-4" />],
                                                ] as [ComposeContentType, string, React.ReactNode][]).map(([type, label, icon]) => (
                                                    <button key={type} onClick={() => openComposer(type)}
                                                        className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 text-left">
                                                        <span className="text-gray-500">{icon}</span>
                                                        {label}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                    {/* Reload */}
                                    <button onClick={() => {
                                        swrDel('systemPosts'); loadingGuardRef.current['systemPosts'] = false;
                                        swrDel('fbPosts_'); loadingGuardRef.current['fbPagePosts'] = false;
                                        loadSystemPosts(); loadFbPagePosts();
                                    }}
                                        className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 border border-gray-200" title="Làm mới">
                                        <RefreshCw className={`w-4 h-4 ${(postsLoading || fbPostsLoading || verifying) ? 'animate-spin text-blue-500' : ''}`} />
                                    </button>
                                </div>
                            </div>

                            {/* Sub-view placeholder for non-posts items */}
                            {contentSubView !== 'posts' ? (
                                renderContentSubView()
                            ) : !selectedPost ? (
                                <>
                                    {/* ── Summary and status tabs ── */}
                                    <div className="bg-white border-b border-gray-200 shrink-0">
                                        <div className="flex items-center gap-2 px-4 sm:px-5 py-3 overflow-x-auto">
                                            {statusTabs.map(({ key, label, count }) => (
                                                <button key={key} onClick={() => { setPostFilter(key); setSelectedRows(new Set()); }}
                                                    className={`flex items-center gap-2 px-3 py-2 text-sm font-semibold rounded-lg border whitespace-nowrap transition-colors ${
                                                        postFilter === key
                                                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                                            : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                                                    }`}>
                                                    {label}
                                                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${postFilter === key ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'}`}>
                                                        {count > 99 ? '99+' : count}
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                        {contentTotals.missingInsights > 0 && (postFilter === 'published' || postFilter === 'all') && (
                                            <div className="mx-4 sm:mx-5 mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 flex items-start gap-2">
                                                <BarChart2 className="w-4 h-4 shrink-0 mt-0.5" />
                                                <span>
                                                    {contentTotals.missingInsights} bài chưa có insights đầy đủ. Bài mới có thể cần vài giờ để Facebook trả dữ liệu hoặc tài khoản cần quyền `read_insights`.
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    {/* ── Filter bar ── */}
                                    <div className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-3 border-b border-gray-100 bg-white shrink-0">
                                        {/* Bộ lọc */}
                                        <div className="relative w-full sm:w-auto">
                                            <button onClick={() => setFilterMenuOpen(o => !o)}
                                                 className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-1.5 px-3 py-2 border border-gray-300 text-sm text-gray-700 rounded-md hover:bg-gray-50 transition-colors">
                                                {selectedPostTypeLabel} <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                                            </button>
                                            {filterMenuOpen && (
                                                <div className="absolute top-full left-0 mt-1 w-44 bg-white border border-gray-200 rounded-xl shadow-lg z-20 py-1">
                                                    {([
                                                        { key: 'all', label: 'Tất cả loại' },
                                                        { key: 'photo', label: 'Ảnh' },
                                                        { key: 'video', label: 'Video' },
                                                        { key: 'text', label: 'Văn bản' },
                                                    ] as const).map(({ key, label }) => (
                                                        <button key={key} onClick={() => { setPostTypeFilter(key); setFilterMenuOpen(false); }}
                                                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 transition-colors ${postTypeFilter === key ? 'text-blue-600 font-medium' : 'text-gray-700'}`}>
                                                            {postTypeFilter === key ? '✓ ' : ''}{label}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        {/* Account filter */}
                                        {fbAccounts.length > 1 && (
                                            <div className="relative w-full sm:w-auto">
                                                <button onClick={() => setAccountMenuOpen(o => !o)}
                                                    className="w-full sm:w-auto flex items-center gap-1.5 px-3 py-2 border border-gray-300 text-sm text-gray-700 rounded-md hover:bg-gray-50 transition-colors sm:max-w-[180px]">
                                                    {FB_ICON}
                                                    <span className="truncate">{activeAccountName}</span>
                                                    <ChevronDown className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                                                </button>
                                                {accountMenuOpen && (
                                                    <div className="absolute top-full left-0 mt-1 w-52 bg-white border border-gray-200 rounded-xl shadow-lg z-20 py-1">
                                                        <button onClick={() => { applyUnifiedAccountSelection([]); setAccountMenuOpen(false); }}
                                                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${!postAccountFilter ? 'text-blue-600 font-medium' : 'text-gray-700'}`}>
                                                            {!postAccountFilter ? '✓ ' : ''}Tất cả trang
                                                        </button>
                                                        {fbAccounts.map(a => (
                                                            <button key={a.id} onClick={() => { applyUnifiedAccountSelection([a.id]); setAccountMenuOpen(false); }}
                                                                className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 truncate ${postAccountFilter === a.accountIdentifier ? 'text-blue-600 font-medium' : 'text-gray-700'}`}>
                                                                {postAccountFilter === a.accountIdentifier ? '✓ ' : ''}{a.accountName}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Search */}
                                        <div className="relative w-full sm:w-auto sm:flex-1 lg:flex-none">
                                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                                                <input value={postSearch} onChange={e => setPostSearch(e.target.value)}
                                                    placeholder="Tìm nội dung, ID bài viết..."
                                                className="pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-400 w-full sm:w-72" />
                                        </div>

                                        {(postSearch || postTypeFilter !== 'all' || postAccountFilter || postFilter !== 'published') && (
                                            <button
                                                onClick={() => {
                                                    setPostSearch('');
                                                    setPostTypeFilter('all');
                                                    setPostAccountFilter(null);
                                                    setPostFilter('published');
                                                    setSelectedRows(new Set());
                                                }}
                                                className="px-3 py-2 text-sm text-gray-600 border border-gray-200 rounded-md hover:bg-gray-50"
                                            >
                                                Xóa lọc
                                            </button>
                                        )}

                                        {/* Spacer */}
                                        <div className="hidden lg:block flex-1" />

                                        {/* Selected count */}
                                        {selectedRows.size > 0 && (
                                            <span className="text-xs text-blue-600 font-medium">{selectedRows.size} đã chọn</span>
                                        )}

                                        {/* Date range (combined post filter + insights period) */}
                                        <div className="relative w-full sm:w-auto">
                                            <button onClick={() => setDateMenuOpen(o => !o)}
                                                className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-1.5 px-3 py-2 border border-gray-300 text-sm text-gray-700 rounded-md hover:bg-gray-50 transition-colors">
                                                <Calendar className="w-3.5 h-3.5 text-gray-400" />
                                                {dateRange === 'custom'
                                                    ? `${customDateFrom} → ${customDateTo}`
                                                    : dateRangeLabel[dateRange]}
                                                <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                                            </button>
                                            {dateMenuOpen && (
                                                <div className="absolute top-full left-0 sm:left-auto sm:right-0 mt-1 w-56 bg-white border border-gray-200 rounded-xl shadow-lg z-20 py-1">
                                                    {(Object.entries(dateRangeLabel) as [DateRange, string][]).map(([key, label]) => (
                                                        <button key={key} onClick={() => { setDateRange(key); setDateMenuOpen(false); }}
                                                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 transition-colors ${dateRange === key ? 'text-blue-600 font-medium' : 'text-gray-700'}`}>
                                                            {dateRange === key ? '✓ ' : ''}{label}
                                                        </button>
                                                    ))}
                                                    <button onClick={() => setDateRange('custom')}
                                                        className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 transition-colors ${dateRange === 'custom' ? 'text-blue-600 font-medium' : 'text-gray-700'}`}>
                                                        {dateRange === 'custom' ? '✓ ' : ''}Tùy chỉnh...
                                                    </button>
                                                    {dateRange === 'custom' && (
                                                        <div className="px-4 py-2 border-t border-gray-100 flex flex-col gap-2">
                                                            <label className="text-xs text-gray-500">Từ ngày</label>
                                                            <input type="date" value={customDateFrom}
                                                                max={customDateTo}
                                                                onChange={e => setCustomDateFrom(e.target.value)}
                                                                className="w-full border border-gray-200 rounded px-2 py-1 text-sm" />
                                                            <label className="text-xs text-gray-500">Đến ngày</label>
                                                            <input type="date" value={customDateTo}
                                                                min={customDateFrom}
                                                                max={new Date().toISOString().slice(0, 10)}
                                                                onChange={e => setCustomDateTo(e.target.value)}
                                                                className="w-full border border-gray-200 rounded px-2 py-1 text-sm" />
                                                            <button onClick={() => setDateMenuOpen(false)}
                                                                className="mt-1 w-full bg-blue-600 text-white text-sm rounded py-1 hover:bg-blue-700 transition-colors">
                                                                Áp dụng
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* Column settings */}
                                        <button title="Tùy chỉnh cột" onClick={openColumnModal}
                                            className="w-full sm:w-auto flex items-center justify-center p-2 border border-gray-300 rounded-md hover:bg-gray-50 text-gray-500 transition-colors">
                                            <MoreHorizontal className="w-4 h-4" />
                                        </button>
                                    </div>

                                    {/* ── Table ── */}
                                    <div className="min-h-[420px] overflow-x-auto p-4 pb-8" onClick={() => { setFilterMenuOpen(false); setDateMenuOpen(false); setExportMenuOpen(false); setAccountMenuOpen(false); }}>
                                        <div className="bg-white border border-gray-200 rounded-lg shadow-sm" style={{ minWidth: tableScrollWidth }}>
                                        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-3">
                                            <div>
                                                <p className="text-sm font-bold text-gray-900">Danh sách nội dung</p>
                                                <p className="text-xs text-gray-500 mt-0.5">
                                                    {postFilter === 'published' ? displayedFbPosts.length : postFilter === 'all' ? fbRowsForAll.length + systemRowsForAll.length : systemRowsForAll.length} mục đang hiển thị
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 text-xs text-gray-500 flex-wrap justify-end">
                                                {(postFilter === 'published' || postFilter === 'all') && (
                                                    <>
                                                        <span className="px-2 py-1 rounded-full bg-green-50 text-green-700 font-semibold">{contentTotals.withInsights} có insights</span>
                                                        <span className="px-2 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold">{contentTotals.withMedia} có media</span>
                                                        <span className="px-2 py-1 rounded-full bg-blue-50 text-blue-700 font-semibold">{contentTotals.videos} video</span>
                                                    </>
                                                )}
                                                {selectedRows.size > 0 && <span className="px-2 py-1 rounded-full bg-blue-50 text-blue-700 font-semibold">{selectedRows.size} đã chọn</span>}
                                                <span>Sắp xếp: {POST_COLUMN_DEFS.find(c => c.key === postSort.key)?.label || 'Ngày đăng'} {postSort.direction === 'desc' ? 'giảm dần' : 'tăng dần'}</span>
                                            </div>
                                        </div>
                                        {(postFilter === 'published' || postFilter === 'all') && visibleMetricColumns.length > 3 && (
                                            <div className="px-4 py-2 border-b border-gray-100 bg-slate-50 text-xs text-slate-500 flex items-center gap-2">
                                                <ChevronRight className="w-3.5 h-3.5" />
                                                Kéo thanh ngang phía dưới bảng hoặc giữ Shift và lăn chuột để xem các cột dữ liệu bên phải.
                                            </div>
                                        )}
                                        {/* Table header */}
                                        <div className="flex items-center px-4 py-2.5 border-b border-gray-200 bg-gray-50 sticky top-0 z-10"
                                            style={{ minWidth: tableScrollWidth }}>
                                            <div className="w-8 shrink-0 flex items-center">
                                                <input type="checkbox"
                                                    checked={postFilter === 'published' ? allFbSelected : postFilter === 'all' ? allMixedSelected : allSysSelected}
                                                    onChange={postFilter === 'published' ? toggleAllFb : postFilter === 'all' ? toggleAllMixed : toggleAllSys}
                                                    className="w-4 h-4 rounded accent-blue-600 cursor-pointer" />
                                            </div>
                                            {visiblePostColumnSet.has('title') && <div className="flex-1 min-w-0 text-xs font-semibold text-gray-500 uppercase tracking-wide">Tiêu đề</div>}
                                            {visiblePostColumnSet.has('createdTime') && (
                                                <button onClick={() => togglePostSort('createdTime')}
                                                    className={`w-36 h-16 shrink-0 flex items-center justify-center gap-1 text-xs font-semibold uppercase tracking-wide transition-colors hover:bg-gray-100 ${postSort.key === 'createdTime' ? 'text-blue-700 bg-blue-50/70' : 'text-gray-500'}`}>
                                                    Ngày đăng
                                                    <span className="flex flex-col leading-none text-[10px]">
                                                        <span className={postSort.key === 'createdTime' && postSort.direction === 'asc' ? 'text-blue-700' : 'text-gray-400'}>▲</span>
                                                        <span className={postSort.key === 'createdTime' && postSort.direction === 'desc' ? 'text-blue-700' : 'text-gray-400'}>▼</span>
                                                    </span>
                                                </button>
                                            )}
                                            {visiblePostColumnSet.has('status') && <div className="w-32 shrink-0 text-xs font-semibold text-gray-500 uppercase tracking-wide">Trạng thái</div>}
                                            {(postFilter === 'published' || postFilter === 'all') && (() => {
                                                const suffix = dateRange === '7days' ? ' (7n)'
                                                    : dateRange === '28days' ? ' (28n)'
                                                    : dateRange === '90days' ? ' (90n)'
                                                    : dateRange === 'custom' ? ' (tùy chỉnh)'
                                                    : '';
                                                return visibleMetricColumns.map(h => {
                                                    const label = suffix && (h.key === 'views' || h.key === 'reach' || h.key === 'videoViews' || h.key === 'engagements')
                                                        ? h.label + suffix
                                                        : h.label;
                                                    return metricHeader(h.key, label, h.title);
                                                });
                                            })()}
                                        </div>

                                        {/* ── Rows: Published (real FB data) ── */}
                                        {(postFilter === 'published' || postFilter === 'all') && (
                                            <>
                                                {postFilter === 'published' && fbPostsLoading && fbPagePosts.length === 0 ? (
                                                    <div className="flex justify-center py-20">
                                                        <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                                    </div>
                                                ) : postFilter === 'published' && displayedFbPosts.length === 0 ? (
                                                    <div className="text-center py-20 text-gray-400">
                                                        <FileText className="w-12 h-12 mx-auto mb-3 opacity-20" />
                                                        <p className="text-sm font-medium text-gray-500">Không có bài viết đã đăng</p>
                                                        <p className="text-xs text-gray-400 mt-1">Thử thay đổi khoảng thời gian</p>
                                                    </div>
                                                ) : (postFilter === 'all' ? fbRowsForAll : displayedFbPosts).map(post => {
                                                    const isSelected = selectedRows.has(post.id);
                                                    const text = post.message || post.story || '';
                                                    const displayImage = post.fullPicture || getFallbackImageForFbPost(post);
                                                    const isVideo = post.videoViews > 0;
                                                    return (
                                                        <div key={post.id} onClick={() => openPostDetail(post)}
                                                            style={{ minWidth: tableScrollWidth }}
                                                            className={`group flex items-center px-4 py-3 border-b border-gray-100 transition-colors cursor-pointer ${isSelected ? 'bg-blue-50' : 'hover:bg-gray-50/70'}`}>
                                                            <div className="w-8 shrink-0 flex items-center">
                                                                <input type="checkbox" checked={isSelected} onClick={e => e.stopPropagation()} onChange={() => toggleRow(post.id)}
                                                                    className="w-4 h-4 rounded accent-blue-600 cursor-pointer" />
                                                            </div>
                                                            {/* Title cell */}
                                                            {visiblePostColumnSet.has('title') && (
                                                                <div className="flex-1 min-w-0 flex items-start gap-3 pr-4">
                                                                    <div className="relative shrink-0">
                                                                        {displayImage ? (
                                                                            <img src={displayImage} alt="" className="w-14 h-14 rounded-lg object-cover border border-gray-200" />
                                                                        ) : (
                                                                            <div className="w-14 h-14 rounded-lg bg-blue-50 border border-gray-200 flex items-center justify-center">
                                                                                {isVideo ? <Video className="w-5 h-5 text-blue-400" /> : <FileText className="w-5 h-5 text-gray-300" />}
                                                                            </div>
                                                                        )}
                                                                        <span className="absolute -bottom-1 -right-1 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-gray-200 shadow-sm">{FB_ICON}</span>
                                                                    </div>
                                                                    <div className="flex-1 min-w-0">
                                                                        <p className="text-sm font-medium text-gray-900 line-clamp-1 leading-snug">{text || 'Bài viết không có nội dung'}</p>
                                                                        <p className="text-[11px] text-gray-400 mt-0.5 flex items-center gap-1">
                                                                            {FB_ICON}<span>{post._pageName}</span>
                                                                            <span className="mx-0.5">•</span>
                                                                            <span>{isVideo ? 'Video' : displayImage ? 'Ảnh' : 'Văn bản'}</span>
                                                                            <span className="mx-0.5">•</span>
                                                                            <span className={post.hasInsightsData ? 'text-green-600' : 'text-amber-600'}>
                                                                                {post.hasInsightsData ? 'Insights đầy đủ' : 'Thiếu insights'}
                                                                            </span>
                                                                        </p>
                                                                        {/* Metrics mini-row */}
                                                                        <div className="flex items-center gap-3 mt-0.5 text-[11px] text-gray-400">
                                                                            <span className="flex items-center gap-0.5"><ThumbsUp className="w-3 h-3" />{fmtNum(post.reactions ?? post.likeCount ?? 0)}</span>
                                                                            <span className="flex items-center gap-0.5"><MessageCircle className="w-3 h-3" />{fmtNum(post.commentCount ?? 0)}</span>
                                                                            <span className="flex items-center gap-0.5"><Share2 className="w-3 h-3" />{fmtNum(post.shareCount)}</span>
                                                                        </div>
                                                                        {/* Hover action buttons */}
                                                                        <div className="flex items-center gap-1 mt-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                            {post.permalink && (
                                                                                <a href={post.permalink} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}
                                                                                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-md hover:bg-gray-50 shadow-sm">
                                                                                    <ExternalLink className="w-3 h-3" /> Xem bài viết
                                                                                </a>
                                                                            )}
                                                                            <button onClick={e => { e.stopPropagation(); loadComments(post); }}
                                                                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-md hover:bg-gray-50 shadow-sm">
                                                                                <MessageCircle className="w-3 h-3" /> Bình luận
                                                                            </button>
                                                                            <button onClick={e => { e.stopPropagation(); deletePublishedFromFacebook(post); }} disabled={deletingPostId === post.id}
                                                                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 bg-white border border-red-200 rounded-md hover:bg-red-50 shadow-sm disabled:opacity-40">
                                                                                {deletingPostId === post.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                                                                                Xóa
                                                                            </button>
                                                                            {post.permalink && (
                                                                                <a href={`https://www.facebook.com/ads/create?post_id=${post.id}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}
                                                                                    className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 shadow-sm">
                                                                                    Tạo quảng cáo
                                                                                </a>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {/* Date */}
                                                            {visiblePostColumnSet.has('createdTime') && <div className="w-36 shrink-0">
                                                                <p className="text-sm text-gray-700 tabular-nums">{fmtDate(post.createdTime)}</p>
                                                            </div>}
                                                            {/* Status */}
                                                            {visiblePostColumnSet.has('status') && <div className="w-32 shrink-0">
                                                                <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                                                                    <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> Đã đăng
                                                                </span>
                                                            </div>}
                                                            {(postFilter === 'published' || postFilter === 'all') && visibleMetricColumns.map(col =>
                                                                ['reactions', 'comments', 'shares', 'engagements'].includes(col.key) ? (
                                                                    <div key={col.key} className="w-32 shrink-0 text-center text-sm tabular-nums text-gray-700">
                                                                        {metricValueForPost(post, col.key)}
                                                                    </div>
                                                                ) : (() => {
                                                                    const hasData = post.hasInsightsData;
                                                                    const val = hasData ? metricValueForPost(post, col.key) : null;
                                                                    return (
                                                                        <div key={col.key}
                                                                            title={!hasData ? 'Facebook chưa có dữ liệu insights cho bài này. Bài mới cần vài giờ, hoặc tài khoản cần quyền read_insights.' : undefined}
                                                                            className={`w-32 shrink-0 text-center text-sm tabular-nums cursor-default ${hasData ? 'text-gray-700' : 'text-gray-400'}`}>
                                                                            {val ?? <span className="text-gray-400 text-xs" title="Chưa có dữ liệu từ Facebook">—</span>}
                                                                        </div>
                                                                    );
                                                                })()
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                                {/* Load more — works for both Đã đăng and Tất cả tabs */}
                                                {(postFilter === 'published' || postFilter === 'all') && Object.values(fbPostNextCursors).some(c => c !== null) && (
                                                    <div className="flex justify-center py-4">
                                                        <button onClick={loadMoreFbPosts} disabled={loadingMorePosts}
                                                            className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 shadow-sm disabled:opacity-60 transition-colors">
                                                            {loadingMorePosts
                                                                ? <><div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />Đang tải...</>
                                                                : <><RefreshCw className="w-4 h-4" />Tải thêm bài viết</>}
                                                        </button>
                                                    </div>
                                                )}
                                            </>
                                        )}

                                        {/* ── Rows: System posts (other filters) ── */}
                                        {postFilter !== 'published' && (
                                            <>
                                                {(postsLoading || (postFilter === 'all' && fbPostsLoading)) && systemRowsForAll.length === 0 && fbRowsForAll.length === 0 ? (
                                                    <div className="flex justify-center py-20">
                                                        <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                                                    </div>
                                                ) : systemRowsForAll.length === 0 && (postFilter !== 'all' || fbRowsForAll.length === 0) ? (
                                                    <div className="text-center py-20 text-gray-400">
                                                        <FileText className="w-12 h-12 mx-auto mb-3 opacity-20" />
                                                        <p className="text-sm font-medium text-gray-500">Không có bài viết nào</p>
                                                        <button onClick={() => setTab('compose')}
                                                            className="mt-3 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
                                                            + Tạo bài viết mới
                                                        </button>
                                                    </div>
                                                ) : systemRowsForAll.map(post => {
                                                    const isSelected = selectedRows.has(post.id);
                                                    const effStatus = getEffectiveSystemStatus(post);
                                                    const imgUrl = post.featuredImageUrl
                                                        ? resolveMediaUrl(post.featuredImageUrl)
                                                        : null;
                                                    return (
                                                        <div key={post.id}
                                                            style={{ minWidth: tableScrollWidth }}
                                                            className={`group flex items-center px-4 py-3 border-b border-gray-100 transition-colors ${isSelected ? 'bg-blue-50' : 'hover:bg-gray-50/70'}`}>
                                                            <div className="w-8 shrink-0 flex items-center">
                                                                <input type="checkbox" checked={isSelected} onChange={() => toggleRow(post.id)}
                                                                    className="w-4 h-4 rounded accent-blue-600 cursor-pointer" />
                                                            </div>
                                                            {/* Title cell */}
                                                            {visiblePostColumnSet.has('title') && (
                                                                <div className="flex-1 min-w-0 flex items-start gap-3 pr-4">
                                                                    <div className="relative shrink-0">
                                                                        {imgUrl ? (
                                                                            <img src={imgUrl} alt="" className="w-14 h-14 rounded-lg object-cover border border-gray-200" />
                                                                        ) : (
                                                                            <div className="w-14 h-14 rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center">
                                                                                <FileText className="w-5 h-5 text-gray-300" />
                                                                            </div>
                                                                        )}
                                                                        <div className="absolute -bottom-1 -right-1 flex">
                                                                            {post.targets?.some(t => t.platform === 1) && (
                                                                                <span className="w-5 h-5 bg-white rounded-full flex items-center justify-center border border-gray-200 shadow-sm">{FB_ICON}</span>
                                                                            )}
                                                                            {post.targets?.some(t => t.platform === 3) && (
                                                                                <span className="w-5 h-5 bg-white rounded-full flex items-center justify-center border border-gray-200 shadow-sm -ml-1">{IG_ICON}</span>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex-1 min-w-0">
                                                                        <p className="text-sm font-medium text-gray-900 line-clamp-1">{post.content}</p>
                                                                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                                                            {post.targets?.map((t, i) => {
                                                                                const acc = allAccounts.find(a => a.id === t.socialAccountId);
                                                                                return acc ? (
                                                                                    <span key={i} className="flex items-center gap-1 text-[11px] text-gray-400">
                                                                                        {t.platform === 1 ? FB_ICON : IG_ICON} {acc.accountName}
                                                                                    </span>
                                                                                ) : null;
                                                                            })}
                                                                        </div>
                                                                        {post.targets?.some(t => t.status === 3) && (
                                                                            <p className="text-xs text-red-500 mt-0.5 line-clamp-1">
                                                                                {post.targets.find(t => t.status === 3)?.lastError}
                                                                            </p>
                                                                        )}
                                                                        {/* Hover actions */}
                                                                        <div className="flex items-center gap-1 mt-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                            {post.targets?.map((t, i) => {
                                                                                const fbId = t.publishedPostId;
                                                                                const eff = t.platform === 1 && t.status === 2 && fbId && fbExistsMap[fbId] === false ? 4 : t.status;
                                                                                return (
                                                                                    <span key={i} className="contents">
                                                                                        {t.publishedUrl && eff === 2 && (
                                                                                            <a href={t.publishedUrl} target="_blank" rel="noreferrer"
                                                                                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-md hover:bg-gray-50 shadow-sm">
                                                                                                <ExternalLink className="w-3 h-3" /> Xem
                                                                                            </a>
                                                                                        )}
                                                                                        {t.platform === 1 && eff === 2 && (
                                                                                            <button onClick={() => loadComments(post)}
                                                                                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-md hover:bg-gray-50 shadow-sm">
                                                                                                <MessageCircle className="w-3 h-3" /> Bình luận
                                                                                            </button>
                                                                                        )}
                                                                                        {t.platform === 1 && eff === 2 && fbId && fbExistsMap[fbId] !== false && (
                                                                                            <button onClick={() => deleteFromSocialTarget(post, 1)} disabled={deletingPostId === post.id}
                                                                                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 bg-white border border-red-200 rounded-md hover:bg-red-50 shadow-sm disabled:opacity-40">
                                                                                                {deletingPostId === post.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                                                                                                Xóa FB
                                                                                            </button>
                                                                                        )}
                                                                                        {t.platform === 3 && eff === 2 && t.publishedPostId && fbExistsMap[t.publishedPostId] !== false && (
                                                                                            <button onClick={() => deleteFromSocialTarget(post, 3)} disabled={deletingPostId === post.id}
                                                                                                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 bg-white border border-red-200 rounded-md hover:bg-red-50 shadow-sm disabled:opacity-40">
                                                                                                {deletingPostId === post.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                                                                                                Xóa IG
                                                                                            </button>
                                                                                        )}
                                                                                    </span>
                                                                                );
                                                                            })}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {/* Date */}
                                                            {visiblePostColumnSet.has('createdTime') && (
                                                                <div className="w-36 shrink-0">
                                                                    <p className="text-sm text-gray-700 tabular-nums">{fmtDate(getSystemPostDate(post))}</p>
                                                                </div>
                                                            )}
                                                            {/* Status */}
                                                            {visiblePostColumnSet.has('status') && <div className="w-32 shrink-0">{postStatusIcon(effStatus)}</div>}
                                                            {postFilter === 'all' && visibleMetricColumns.map(col => (
                                                                <div key={col.key} className="w-32 shrink-0 text-center text-sm tabular-nums text-gray-300">—</div>
                                                            ))}
                                                        </div>
                                                    );
                                                })}
                                            </>
                                        )}
                                        </div>
                                    </div>
                                </>
                            ) : (
                                /* ── Comments view ── */
                                <div className="flex flex-col flex-1 min-h-0">
                                    <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 bg-white shrink-0">
                                        <button onClick={() => setSelectedPost(null)} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-500">
                                            <ChevronLeft className="w-4 h-4" />
                                        </button>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-gray-800 truncate">{selectedPost.content}</p>
                                            <p className="text-xs text-gray-400">
                                                Bình luận trên Facebook{selectedPost.pageName ? ` · ${selectedPost.pageName}` : ''}
                                            </p>
                                        </div>
                                        {selectedPost.permalink && (
                                            <a href={selectedPost.permalink} target="_blank" rel="noreferrer"
                                                className="px-3 py-1.5 text-xs font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50">
                                                Xem bài
                                            </a>
                                        )}
                                        <button onClick={hideSensitiveComments}
                                            className="px-3 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
                                            title="Ẩn comment có SĐT hoặc email">
                                            Ẩn SĐT/email
                                        </button>
                                        <button onClick={() => loadComments(selectedPost)} className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 flex items-center gap-1.5" title="Đồng bộ comment mới nhất">
                                            <RefreshCw className="w-3.5 h-3.5" /> Đồng bộ
                                        </button>
                                    </div>

                                    {/* ── Bulk action toolbar ── */}
                                    <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-100 bg-white shrink-0">
                                        {/* Comment filter */}
                                        <div className="flex items-center gap-1 border border-gray-200 rounded-lg overflow-hidden text-xs">
                                            {([
                                                { key: 'all' as const, label: 'Tất cả' },
                                                { key: 'visible' as const, label: 'Hiển thị' },
                                                { key: 'hidden' as const, label: 'Đã ẩn' },
                                            ]).map(f => (
                                                <button key={f.key} onClick={() => setCommentFilter(f.key)}
                                                    className={`px-2.5 py-1.5 font-medium transition-colors ${commentFilter === f.key ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
                                                    {f.label}
                                                </button>
                                            ))}
                                        </div>
                                        <span className="text-xs text-gray-400 flex-1">{flattenComments(comments).length} bình luận</span>
                                        {selectedComments.size > 0 && (
                                            <>
                                                <span className="text-xs text-blue-600 font-medium">{selectedComments.size} đã chọn</span>
                                                <button onClick={() => bulkHideComments(true)} disabled={bulkCommentLoading}
                                                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50">
                                                    <EyeOff className="w-3 h-3" /> Ẩn
                                                </button>
                                                <button onClick={() => bulkHideComments(false)} disabled={bulkCommentLoading}
                                                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg hover:bg-green-100 disabled:opacity-50">
                                                    <Eye className="w-3 h-3" /> Hiện
                                                </button>
                                                <button onClick={bulkDeleteComments} disabled={bulkCommentLoading}
                                                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50">
                                                    <Trash2 className="w-3 h-3" /> Xóa
                                                </button>
                                                <button onClick={() => setSelectedComments(new Set())}
                                                    className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400">
                                                    <X className="w-3.5 h-3.5" />
                                                </button>
                                            </>
                                        )}
                                        {bulkCommentLoading && <Loader2 className="w-4 h-4 animate-spin text-blue-500" />}
                                    </div>

                                    <div className="flex-1 overflow-y-auto bg-gray-50">
                                        {commentsLoading ? (
                                            <div className="flex justify-center py-16"><div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>
                                        ) : comments.length === 0 ? (
                                            <div className="text-center py-16">
                                                <MessageCircle className="w-10 h-10 mx-auto mb-3 text-gray-200" />
                                                <p className="text-sm text-gray-400">Chưa có bình luận nào.</p>
                                            </div>
                                        ) : (
                                            <div className="p-4 space-y-2 max-w-2xl mx-auto">
                                                {comments.filter(c => {
                                                    if (commentFilter === 'hidden') return c.isHidden;
                                                    if (commentFilter === 'visible') return !c.isHidden;
                                                    return true;
                                                }).map((comment: FbComment) => {
                                                    const isChecked = selectedComments.has(comment.id);
                                                    return (
                                                    <div key={comment.id} className={`rounded-xl p-3.5 ${comment.isHidden ? 'bg-gray-100 opacity-60' : isChecked ? 'bg-blue-50 border border-blue-200' : 'bg-white border border-gray-100 shadow-sm'}`}>
                                                        <div className="flex items-start gap-3">
                                                            <input type="checkbox" checked={isChecked}
                                                                onChange={() => setSelectedComments(prev => {
                                                                    const next = new Set(prev);
                                                                    next.has(comment.id) ? next.delete(comment.id) : next.add(comment.id);
                                                                    return next;
                                                                })}
                                                                className="mt-1 w-4 h-4 rounded accent-blue-600 cursor-pointer shrink-0" />
                                                            <div className="w-8 h-8 rounded-full bg-gray-200 overflow-hidden shrink-0 border border-gray-100 relative flex items-center justify-center">
                                                                {comment.fromPicture && (
                                                                    <img src={comment.fromPicture} alt="" className="absolute inset-0 w-full h-full object-cover" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = 'none'; }} />
                                                                )}
                                                                <span className="relative z-0 text-gray-600 font-semibold text-sm">{(comment.fromName || comment.fromId || '?').charAt(0).toUpperCase()}</span>
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex items-start justify-between gap-2">
                                                                    <div>
                                                                        <span className="text-sm font-semibold text-gray-900">{comment.fromName || comment.fromId || 'Người dùng Facebook'}</span>
                                                                        {comment.isHidden && <span className="ml-2 text-[10px] text-gray-400 bg-gray-200 px-1.5 py-0.5 rounded">Đã ẩn</span>}
                                                                        <p className="text-sm text-gray-700 mt-0.5">{comment.message}</p>
                                                                        <div className="flex items-center gap-3 mt-1 text-xs text-gray-400">
                                                                            <span>{timeAgo(comment.createdTime)}</span>
                                                                            {(comment.likeCount ?? 0) > 0 && <span className="flex items-center gap-0.5"><ThumbsUp className="w-3 h-3 text-blue-500" />{comment.likeCount ?? 0}</span>}
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex gap-0.5 shrink-0">
                                                                        <button onClick={() => hideComment(comment.id, !comment.isHidden)}
                                                                            title={comment.isHidden ? 'Hiện bình luận' : 'Ẩn bình luận'}
                                                                            className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-700 transition-colors">
                                                                            {comment.isHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                                                                        </button>
                                                                        <button onClick={() => setReplyingTo(replyingTo === comment.id ? null : comment.id)}
                                                                            className={`p-1.5 rounded-lg transition-colors ${replyingTo === comment.id ? 'bg-blue-100 text-blue-600' : 'hover:bg-gray-100 text-gray-400 hover:text-blue-600'}`}>
                                                                            <MessageCircle className="w-4 h-4" />
                                                                        </button>
                                                                        <button onClick={() => deleteComment(comment.id)}
                                                                            className="p-1.5 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-600 transition-colors">
                                                                            <Trash2 className="w-4 h-4" />
                                                                        </button>
                                                                    </div>
                                                                </div>

                                                                {/* Replies */}
                                                                {comment.replies && comment.replies.length > 0 && (
                                                                    <div className="mt-2.5 ml-1 space-y-2 border-l-2 border-blue-100 pl-3">
                                                                        {comment.replies.map((r: any) => (
                                                                            <div key={r.id} className="flex items-start gap-2">
                                                                                <div className="w-6 h-6 rounded-full bg-gray-200 overflow-hidden shrink-0 border border-gray-100 relative flex items-center justify-center">
                                                                                    {r.fromPicture && (
                                                                                        <img src={r.fromPicture} alt="" className="absolute inset-0 w-full h-full object-cover" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = 'none'; }} />
                                                                                    )}
                                                                                    <span className="relative z-0 text-gray-600 font-bold text-[10px]">{(r.fromName || r.fromId || '?').charAt(0).toUpperCase()}</span>
                                                                                </div>
                                                                                <div className="bg-blue-50 rounded-lg px-3 py-1.5 flex-1">
                                                                                    <span className="text-xs font-semibold text-blue-800">{r.fromName || r.fromId || 'Người dùng Facebook'}</span>
                                                                                    <p className="text-xs text-gray-700 mt-0.5">{r.message}</p>
                                                                                    <div className="flex items-center gap-2 mt-0.5 text-xs text-gray-400">
                                                                                        <span>{timeAgo(r.createdTime)}</span>
                                                                                        {r.likeCount > 0 && <span className="flex items-center gap-0.5"><ThumbsUp className="w-3 h-3 text-blue-500" />{r.likeCount}</span>}
                                                                                    </div>
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                )}

                                                                {/* Reply input */}
                                                                {replyingTo === comment.id && (
                                                                    <div className="mt-2.5 flex gap-2">
                                                                        <div className="w-6 h-6 rounded-full bg-blue-500 flex items-center justify-center shrink-0 mt-0.5">{FB_ICON}</div>
                                                                        <div className="flex-1 flex gap-2">
                                                                            <input value={replyText} onChange={e => setReplyText(e.target.value)}
                                                                                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && replyComment(comment.id)}
                                                                                placeholder="Viết câu trả lời..."
                                                                                className="flex-1 text-sm border border-gray-200 rounded-full px-4 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-400 bg-gray-50"
                                                                                autoFocus />
                                                                            <button disabled={sendingReply || !replyText.trim()} onClick={() => replyComment(comment.id)}
                                                                                className="p-2 bg-blue-600 text-white rounded-full disabled:opacity-50 hover:bg-blue-700 transition-colors">
                                                                                <Send className="w-3.5 h-3.5" />
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                    );
}
