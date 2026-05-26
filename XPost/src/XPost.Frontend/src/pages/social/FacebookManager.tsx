import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api, { API_BASE_URL } from '../../lib/axios';
import { getReportingTimezone, formatDateAsYmdInTimeZone } from '../../lib/userTimezone';
import toast from 'react-hot-toast';
import { Loader2, Globe } from 'lucide-react';
import {
    swrGet, swrSet, swrDel,
    resolveMediaUrl,
    conversationPreview, flattenComments, hasSensitiveInfo, normalizeFacebookPostId,
} from './facebook/utils';
import { IG_ICON, DEFAULT_POST_COLUMNS } from './facebook/constants';
import { UnifiedAccountSelector } from './facebook/UnifiedAccountSelector';
import { FacebookInboxTab } from './facebook/FacebookInboxTab';
import { FacebookContentTab } from './facebook/FacebookContentTab';
import { FacebookComposeTab } from './facebook/FacebookComposeTab';
import type {
    SocialAccount, FbComment, FbConversation, FbMessage, SystemPost,
    FbPagePost, IgMedia, CommentThreadContext, FbPostDetailResponse,
    FbInsightHistory, ComposeMediaItem,
    Tab, PostFilter, PlatformFilter, ContentSubView, DateRange, ComposeContentType, InboxSource,
} from './facebook/types';


// ── Main Component ─────────────────────────────────────────────────────────────
export default function SocialHub() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const tab = (searchParams.get('tab') as Tab) || 'posts';
    const setTab = (t: Tab) => navigate(`/social?tab=${t}`, { replace: true });

    const [fbAccounts, setFbAccounts] = useState<SocialAccount[]>([]);
    const [igAccounts, setIgAccounts] = useState<SocialAccount[]>([]);
    const [tokenAlerts, setTokenAlerts] = useState<{ id: string; accountName: string; platform: number }[]>([]);
    const [activePage, setActivePage] = useState<SocialAccount | null>(null); // global page context switcher
    const [selectedInboxAccounts, setSelectedInboxAccounts] = useState<string[]>([]); // account id filters
    const setSelectedInboxAccount = useCallback((value: string | null | ((current: string | null) => string | null)) => {
        setSelectedInboxAccounts(current => {
            const currentSingle = current.length === 1 ? current[0] : null;
            const next = typeof value === 'function' ? value(currentSingle) : value;
            return next ? [next] : [];
        });
    }, []);
    const [selectedComments, setSelectedComments] = useState<Set<string>>(new Set());
    const [bulkCommentLoading, setBulkCommentLoading] = useState(false);
    const [commentFilter, setCommentFilter] = useState<'all' | 'hidden' | 'visible'>('all');
    const [pageInsights, setPageInsights] = useState<Record<string, unknown>[]>([]);
    const [pageInsightsLoading, setPageInsightsLoading] = useState(false);

    // ── Inbox ──────────────────────────────────────────────────────────────────
    const [conversations, setConversations] = useState<FbConversation[]>([]);
    const [convsLoading, setConvsLoading] = useState(false);
    const [selectedConv, setSelectedConv] = useState<FbConversation | null>(null);
    const [messages, setMessages] = useState<FbMessage[]>([]);
    const [msgsLoading, setMsgsLoading] = useState(false);
    const [msgText, setMsgText] = useState('');
    const [sendingMsg, setSendingMsg] = useState(false);
    const [conversationActionLoading, setConversationActionLoading] = useState<string | null>(null);
    const [convSearch, setConvSearch] = useState('');
    const [inboxFilter, setInboxFilter] = useState<'all' | 'unread' | 'priority'>('all');
    const [inboxSource, setInboxSource] = useState<InboxSource>('all');
    const [igConversations, setIgConversations] = useState<FbConversation[]>([]);
    const [igConvsLoading, setIgConvsLoading] = useState(false);
    const [igInboxError, setIgInboxError] = useState<string | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // ── Posts ──────────────────────────────────────────────────────────────────
    const [systemPosts, setSystemPosts] = useState<SystemPost[]>([]);
    const [postsLoading, setPostsLoading] = useState(false);
    const [fbExistsMap, setFbExistsMap] = useState<Record<string, boolean>>({});
    const [verifying, setVerifying] = useState(false);
    const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
    const [postFilter, setPostFilter] = useState<PostFilter>('published');
    const [platformFilter] = useState<PlatformFilter>('all');
    const [postSearch, setPostSearch] = useState('');
    const [selectedPost, setSelectedPost] = useState<CommentThreadContext | null>(null);
    // FB Page posts (real data from Facebook API)
    const [fbPagePosts, setFbPagePosts] = useState<FbPagePost[]>([]);
    const [fbPostsLoading, setFbPostsLoading] = useState(false);
    const [fbPostNextCursors, setFbPostNextCursors] = useState<Record<string, string | null>>({});
    const [loadingMorePosts, setLoadingMorePosts] = useState(false);
    const [igMedia, setIgMedia] = useState<IgMedia[]>([]);
    const [igMediaLoading, setIgMediaLoading] = useState(false);
    const [contentSubView, setContentSubView] = useState<ContentSubView>('posts');
    const [contentSidebarCollapsed, setContentSidebarCollapsed] = useState(false);
    const [dateRange, setDateRange] = useState<DateRange>('90days');
    const [customDateFrom, setCustomDateFrom] = useState(() => {
        const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10);
    });
    const [customDateTo, setCustomDateTo] = useState(() => new Date().toISOString().slice(0, 10));
    const [postTypeFilter, setPostTypeFilter] = useState<'all' | 'photo' | 'video' | 'text'>('all');
    const [filterMenuOpen, setFilterMenuOpen] = useState(false);
    const [exportMenuOpen, setExportMenuOpen] = useState(false);
    const [postAccountFilter, setPostAccountFilter] = useState<string | null>(null);
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    const [dateMenuOpen, setDateMenuOpen] = useState(false);
    const [columnModalOpen, setColumnModalOpen] = useState(false);
    const [columnSearch, setColumnSearch] = useState('');
    const [visiblePostColumns, setVisiblePostColumns] = useState<string[]>(DEFAULT_POST_COLUMNS);
    const [draftPostColumns, setDraftPostColumns] = useState<string[]>(DEFAULT_POST_COLUMNS);
    const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
    const applyUnifiedAccountSelection = useCallback((ids: string[]) => {
        setSelectedInboxAccounts(ids);
        const selectedFbAccounts = fbAccounts.filter(account => ids.includes(account.id));
        setPostAccountFilter(selectedFbAccounts.length === 1 ? selectedFbAccounts[0].accountIdentifier : null);
        setSelectedRows(new Set());
    }, [fbAccounts]);
    const [postSort, setPostSort] = useState<{ key: string; direction: 'asc' | 'desc' }>({ key: 'createdTime', direction: 'desc' });
    const [comments, setComments] = useState<FbComment[]>([]);
    const [commentsLoading, setCommentsLoading] = useState(false);
    const [replyingTo, setReplyingTo] = useState<string | null>(null);
    const [replyText, setReplyText] = useState('');
    const [sendingReply, setSendingReply] = useState(false);
    const [detailPost, setDetailPost] = useState<FbPagePost | null>(null);
    const [detailPage, setDetailPage] = useState<FbPostDetailResponse['page'] | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [detailNewComment, setDetailNewComment] = useState('');
    const [detailCommenting, setDetailCommenting] = useState(false);
    const [detailLiking, setDetailLiking] = useState(false);
    const [detailFromCache, setDetailFromCache] = useState(false);
    const [detailCacheError, setDetailCacheError] = useState<string | null>(null);
    const [insightHistory, setInsightHistory] = useState<FbInsightHistory[]>([]);
    const [insightHistoryLoading, setInsightHistoryLoading] = useState(false);
    const [assetModalOpen, setAssetModalOpen] = useState(false);
    const [assetSaving, setAssetSaving] = useState(false);
    const [editingAsset, setEditingAsset] = useState<SystemPost | null>(null);
    const [assetForm, setAssetForm] = useState({ title: '', content: '', tags: '', linkUrl: '', featuredImageUrl: '' });

    // ── Compose ────────────────────────────────────────────────────────────────
    const [composeContentType, setComposeContentType] = useState<ComposeContentType>('post');
    const [composeMenuOpen, setComposeMenuOpen] = useState(false);
    const inboxPollingRef = useRef(false);
    // In-flight guards: prevent duplicate concurrent API calls
    const loadingGuard = useRef<Record<string, boolean>>({});
    // Stable callback refs: keep latest version without triggering effect re-mounts
    const loadInboxRef = useRef<() => Promise<void>>(() => Promise.resolve());
    const loadIgInboxRef = useRef<() => Promise<void>>(() => Promise.resolve());
    const loadMessagesRef = useRef<(conv: FbConversation) => Promise<void>>(() => Promise.resolve());
    const loadFbPagePostsRef = useRef<() => Promise<void>>(() => Promise.resolve());
    const loadCommentsRef = useRef<(thread: CommentThreadContext) => Promise<void>>(() => Promise.resolve());
    const selectedConvRef = useRef<FbConversation | null>(null);
    const selectedPostRef = useRef<CommentThreadContext | null>(null);
    const conversationsRef = useRef<FbConversation[]>([]);
    const igConversationsRef = useRef<FbConversation[]>([]);
    const realtimeRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [realtimeConnected, setRealtimeConnected] = useState(false);
    const handleRealtimeEventRef = useRef<(evtData: any) => void>(() => {});

    // ── Load accounts ──────────────────────────────────────────────────────────
    useEffect(() => {
        api.get('/socialaccounts').then(res => {
            const all = res.data as SocialAccount[];
            const fb = all.filter(a => a.platform === 1);
            const ig = all.filter(a => a.platform === 3);
            setFbAccounts(fb);
            setIgAccounts(ig);
            // Detect expired tokens by checking connection health
            api.get('/social/meta/connection-health').then(h => {
                const expired = (h.data as any[]).filter(a => a.needsReconnect);
                setTokenAlerts(expired.map(a => ({ id: a.id, accountName: a.accountName, platform: a.platform })));
            }).catch(() => {});
        }).catch(() => toast.error('Không thể tải danh sách tài khoản.'));
    }, []);

    // Sync activePage → inbox filter and posts filter
    useEffect(() => {
        setSelectedInboxAccounts(activePage ? [activePage.id] : []);
        setPostAccountFilter(activePage ? activePage.accountIdentifier : null);
    }, [activePage]);

    useEffect(() => {
        if (selectedInboxAccounts.length !== 1) {
            setPostAccountFilter(null);
            return;
        }

        const selectedFbAccount = fbAccounts.find(account => account.id === selectedInboxAccounts[0]);
        setPostAccountFilter(selectedFbAccount?.accountIdentifier ?? null);
    }, [fbAccounts, selectedInboxAccounts]);

    // ── Inbox ──────────────────────────────────────────────────────────────────
    const inboxReadKey = (platform: number, conversationId: string) => `xpost_read_${platform}_${conversationId}`;

    // Persistent hide list: stores { "platform:convId": hiddenAtMs } so deleted conversations
    // don't reappear on next poll. Automatically unblocked when a new message arrives
    // (updatedTime > hiddenAt), so the user can always reply after the customer messages again.
    const HIDDEN_CONVS_KEY = 'xpost_hidden_convs';
    const getHiddenConvs = (): Record<string, number> => {
        try { return JSON.parse(localStorage.getItem(HIDDEN_CONVS_KEY) || '{}'); }
        catch { return {}; }
    };
    const addHiddenConv = (platform: number, convId: string) => {
        const map = getHiddenConvs();
        map[`${platform}:${convId}`] = Date.now();
        localStorage.setItem(HIDDEN_CONVS_KEY, JSON.stringify(map));
    };
    const isHiddenConv = (platform: number, convId: string, updatedTime?: string) => {
        const map = getHiddenConvs();
        const hiddenAt = map[`${platform}:${convId}`];
        if (!hiddenAt) return false;
        // Auto-unblock: if conversation has new activity after it was hidden (customer sent a new message)
        if (updatedTime) {
            const updatedAt = Date.parse(updatedTime);
            if (Number.isFinite(updatedAt) && updatedAt > hiddenAt) {
                delete map[`${platform}:${convId}`];
                localStorage.setItem(HIDDEN_CONVS_KEY, JSON.stringify(map));
                return false;
            }
        }
        return true;
    };
    const getReadAt = (platform: number, conversationId: string) => {
        const value = localStorage.getItem(inboxReadKey(platform, conversationId));
        const parsed = value ? Date.parse(value) : 0;
        return Number.isFinite(parsed) ? parsed : 0;
    };
    const isReadLocally = (conv: FbConversation) => {
        const platform = conv._platform ?? 1;
        const readAt = getReadAt(platform, conv.id);
        const updatedAt = Date.parse(conv.updatedTime || '');
        return readAt > 0 && Number.isFinite(updatedAt) && readAt >= updatedAt;
    };
    const markConversationReadLocally = (conv: FbConversation) => {
        const platform = conv._platform ?? 1;
        // Use current wall-clock time so page-sent replies don't make the conversation re-appear as unread
        const stamp = new Date().toISOString();
        localStorage.setItem(inboxReadKey(platform, conv.id), stamp);
        const updater = (c: FbConversation) => c.id === conv.id ? { ...c, unreadCount: 0 } : c;
        if (platform === 3) {
            setIgConversations(prev => {
                const next = prev.map(updater);
                swrSet(`igInbox_${igAccounts.map(a => a.id).join('_')}`, next);
                return next;
            });
        } else {
            setConversations(prev => {
                const next = prev.map(updater);
                swrSet(`fbInbox_${fbAccounts.map(a => a.id).join('_')}`, next);
                return next;
            });
        }
        setSelectedConv(prev => prev?.id === conv.id ? { ...prev, unreadCount: 0 } : prev);
    };

    const removeConversationLocally = (conv: FbConversation) => {
        const platform = conv._platform ?? 1;
        addHiddenConv(platform, conv.id);
        localStorage.removeItem(inboxReadKey(platform, conv.id));
        if (platform === 3) {
            setIgConversations(prev => {
                const next = prev.filter(c => c.id !== conv.id);
                swrSet(`igInbox_${igAccounts.map(a => a.id).join('_')}`, next);
                return next;
            });
        } else {
            setConversations(prev => {
                const next = prev.filter(c => c.id !== conv.id);
                swrSet(`fbInbox_${fbAccounts.map(a => a.id).join('_')}`, next);
                return next;
            });
        }
        setSelectedConv(prev => prev?.id === conv.id ? null : prev);
        setMessages([]);
    };

    const loadInbox = useCallback(async () => {
        if (fbAccounts.length === 0) return;
        if (loadingGuard.current['inbox']) return;

        // ── SWR: show cache immediately ──
        const cacheKey = `fbInbox_${fbAccounts.map(a => a.id).join('_')}`;
        const cached = swrGet<FbConversation[]>(cacheKey);
        if (cached && cached.length > 0) {
            setConversations(cached);
            setConvsLoading(false);
        }

        loadingGuard.current['inbox'] = true;
        if (!cached || cached.length === 0) setConvsLoading(true);
        try {
            const results = await Promise.allSettled(
                fbAccounts.map(page =>
                    api.get(`/social/facebook/${page.accountIdentifier}/conversations`)
                        .then(res => (res.data as FbConversation[]).map(c => ({
                            ...c, _pageId: page.id, _pageName: page.accountName, _platform: 1,
                            unreadCount: c.unreadCount ?? 0,
                        })))
                )
            );
            const all: FbConversation[] = results
                .filter(r => r.status === 'fulfilled')
                .flatMap(r => (r as PromiseFulfilledResult<FbConversation[]>).value)
                .filter(c => !isHiddenConv(1, c.id, c.updatedTime));
            all.sort((a, b) => new Date(b.updatedTime).getTime() - new Date(a.updatedTime).getTime());
            // Merge: preserve locally-incremented unreadCount until user opens the conversation
            const prevMap = new Map(conversationsRef.current.map(c => [c.id, c]));
            const merged = all.map(c => {
                const isSelected = selectedConvRef.current?.id === c.id;
                const readLocally = isReadLocally(c);
                return {
                    ...c,
                    unreadCount: isSelected || readLocally ? 0 : Math.max(c.unreadCount ?? 0, prevMap.get(c.id)?.unreadCount ?? 0),
                };
            });
            setConversations(merged);
            if (merged.length > 0) swrSet(cacheKey, merged);
        } catch (err: any) {
            const code = err?.response?.data?.error?.code ?? err?.response?.data?.code;
            if (code === 4 || code === 17 || code === 32) return; // FB rate limit — silent, SSE covers updates
            if (!cached || cached.length === 0) toast.error('Không thể tải hộp thư.');
        } finally {
            setConvsLoading(false);
            loadingGuard.current['inbox'] = false;
        }
    }, [fbAccounts]);

    const loadIgInbox = useCallback(async () => {
        if (igAccounts.length === 0) return;
        if (loadingGuard.current['igInbox']) return;

        // ── SWR: show cache immediately ──
        const cacheKey = `igInbox_${igAccounts.map(a => a.id).join('_')}`;
        const cached = swrGet<FbConversation[]>(cacheKey);
        if (cached && cached.length > 0) {
            setIgConversations(cached);
            setIgConvsLoading(false);
        }

        loadingGuard.current['igInbox'] = true;
        if (!cached || cached.length === 0) setIgConvsLoading(true);
        setIgInboxError(null);
        try {
            const results = await Promise.allSettled(
                igAccounts.map(acc =>
                    api.get(`/social/instagram/${acc.accountIdentifier}/conversations`)
                        .then(res => (res.data as FbConversation[]).map(c => ({
                            ...c, _pageId: acc.id, _pageName: acc.accountName, _platform: 3,
                            snippet: c.snippet ?? null,
                            unreadCount: c.unreadCount ?? 0,
                        })))
                )
            );
            const errors = results
                .filter(r => r.status === 'rejected')
                .map(r => (r as PromiseRejectedResult).reason);
            const all: FbConversation[] = results
                .filter(r => r.status === 'fulfilled')
                .flatMap(r => (r as PromiseFulfilledResult<FbConversation[]>).value)
                .filter(c => !isHiddenConv(3, c.id, c.updatedTime));
            all.sort((a, b) => new Date(b.updatedTime).getTime() - new Date(a.updatedTime).getTime());
            // Merge: preserve lazily-loaded snippets and incremented unreadCount across polling cycles
            const prevIgMap = new Map(igConversationsRef.current.map(c => [c.id, c]));
            const mergedIg = all.map(c => {
                const prev = prevIgMap.get(c.id);
                const isSelected = selectedConvRef.current?.id === c.id;
                const readLocally = isReadLocally(c);
                const apiUnread = c.unreadCount ?? 0;
                const localUnread = prev?.unreadCount ?? 0;
                // IG API often returns unreadCount=0 even for new messages.
                // Use updatedTime change as a proxy: if the conversation got newer
                // and API still says 0, preserve the local count (SSE may have set it).
                // Meta's unread_count for IG DMs is unreliable (almost always 0).
                // Use localStorage read tracking as the single source of truth.
                // If not locally read → always unread (at least 1).
                const unreadCount = isSelected || readLocally ? 0
                    : apiUnread > 0 ? Math.max(apiUnread, localUnread)
                    : Math.max(localUnread, 1);
                return {
                    ...c,
                    snippet: c.snippet?.trim() ? c.snippet : prev?.snippet,
                    unreadCount,
                };
            });
            setIgConversations(mergedIg);
            if (mergedIg.length > 0) swrSet(cacheKey, mergedIg);
            if (errors.length > 0 && mergedIg.length === 0) {
                const rawMsg: string = errors[0]?.response?.data?.detail ?? errors[0]?.message ?? '';
                const isDmScope = rawMsg.includes('#3') || rawMsg.includes('capability') || rawMsg.includes('instagram_manage_messages');
                const msg = isDmScope
                    ? 'Ứng dụng chưa được cấp quyền Messenger API for Instagram. Vào Meta App Dashboard → Add Product → "Messenger" → bật Instagram và đăng ký quyền instagram_manage_messages.'
                    : rawMsg || 'Tin nhắn Instagram chưa được cấu hình.';
                setIgInboxError(msg);
            }
            // Lazy-load snippets only for conversations still null after merge (non-blocking)
            const missingSnippet = mergedIg.filter(c => c.snippet == null).slice(0, 5);
            if (missingSnippet.length > 0) {
                Promise.allSettled(missingSnippet.map(async conv => {
                    const acc = igAccounts.find(a => a.id === conv._pageId);
                    if (!acc) return null;
                    const res = await api.get(`/social/instagram/conversations/${conv.id}/messages`, {
                        params: { igAccountId: acc.accountIdentifier }
                    });
                    const snippet = conversationPreview(res.data || []);
                    return { id: conv.id, snippet: snippet || (res.data?.length > 0 ? '[Hình ảnh / Video]' : '') };
                })).then(previews => {
                    const previewMap = new Map<string, string>();
                    previews.forEach(result => {
                        if (result.status === 'fulfilled' && result.value != null) {
                            previewMap.set(result.value.id, result.value.snippet);
                        }
                    });
                    if (previewMap.size > 0) {
                        setIgConversations(prev => {
                            const updated = prev.map(conv => previewMap.has(conv.id) ? { ...conv, snippet: previewMap.get(conv.id) ?? '' } : conv);
                            swrSet(cacheKey, updated);
                            return updated;
                        });
                    }
                });
            }
        } catch (err: any) {
            const code = err?.response?.data?.error?.code ?? err?.response?.data?.code;
            if (code === 4 || code === 17 || code === 32) return; // FB rate limit — silent
            if (!cached || cached.length === 0) setIgInboxError('Không thể tải hộp thư Instagram.');
        } finally {
            setIgConvsLoading(false);
            loadingGuard.current['igInbox'] = false;
        }
    }, [igAccounts]);

    // Keep stable refs so polling interval uses latest version without recreating
    loadInboxRef.current = loadInbox;
    loadIgInboxRef.current = loadIgInbox;
    selectedConvRef.current = selectedConv;
    selectedPostRef.current = selectedPost;
    conversationsRef.current = conversations;
    igConversationsRef.current = igConversations;

    const realtimeConnectedRef = useRef(realtimeConnected);
    realtimeConnectedRef.current = realtimeConnected;

    useEffect(() => {
        if (tab !== 'inbox') return;
        // Trigger initial load via stable refs (avoids recreating interval when callbacks change)
        if (fbAccounts.length > 0) loadInboxRef.current();
        if (igAccounts.length > 0) loadIgInboxRef.current();
        // Adaptive poll: 10s when SSE is down (max lag), 30s when SSE is live (reliability backup only)
        let timer: ReturnType<typeof setTimeout>;
        const schedule = () => {
            const delay = realtimeConnectedRef.current ? 30000 : 10000;
            timer = setTimeout(async () => {
                if (!inboxPollingRef.current) {
                    inboxPollingRef.current = true;
                    try {
                        await Promise.all([
                            fbAccounts.length > 0 ? loadInboxRef.current() : Promise.resolve(),
                            igAccounts.length > 0 ? loadIgInboxRef.current() : Promise.resolve(),
                        ]);
                    } finally {
                        inboxPollingRef.current = false;
                    }
                }
                schedule();
            }, delay);
        };
        schedule();
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, fbAccounts.length, igAccounts.length]);

    const loadMessages = async (conv: FbConversation) => {
        setSelectedConv(conv);
        markConversationReadLocally(conv);
        setMsgsLoading(true);
        setMessages([]);
        try {
            if (conv._platform === 3) {
                const acc = igAccounts.find(a => a.id === conv._pageId);
                if (!acc) return;
                const res = await api.get(`/social/instagram/conversations/${conv.id}/messages`, {
                    params: { igAccountId: acc.accountIdentifier }
                });
                const loadedMessages = res.data || [];
                setMessages(loadedMessages);
                const preview = conversationPreview(loadedMessages) || (loadedMessages.length > 0 ? '[Hình ảnh / Video]' : '');
                setIgConversations(prev => prev.map(c => c.id === conv.id ? { ...c, snippet: preview || c.snippet, unreadCount: 0 } : c));
                setSelectedConv(prev => prev?.id === conv.id ? { ...prev, snippet: preview || prev.snippet, unreadCount: 0 } : prev);
                markConversationReadLocally({ ...conv, snippet: preview || conv.snippet, unreadCount: 0 });
                // Notify Meta that page has read this conversation (fire-and-forget)
                if (conv.participantId)
                    api.post(`/social/instagram/conversations/${conv.id}/mark-read`, null, {
                        params: { igAccountId: acc.accountIdentifier, recipientId: conv.participantId }
                    }).catch(() => {});
            } else {
                const page = fbAccounts.find(p => p.id === conv._pageId);
                if (!page) return;
                const res = await api.get(`/social/facebook/conversations/${conv.id}/messages`, {
                    params: { pageAccountId: page.accountIdentifier }
                });
                setMessages(res.data || []);
                // Mark conversation as read (fire-and-forget)
                api.post(`/social/facebook/conversations/${conv.id}/mark-read`, null, {
                    params: { pageAccountId: page.accountIdentifier, recipientId: conv.participantId }
                }).catch(() => {});
                // Clear unread badge locally
                setConversations(prev => prev.map(c => c.id === conv.id ? { ...c, unreadCount: 0 } : c));
                markConversationReadLocally({ ...conv, unreadCount: 0 });
            }
            setTimeout(() => {
                const messageList = messagesEndRef.current?.parentElement;
                if (messageList) {
                    messageList.scrollTo({ top: messageList.scrollHeight, behavior: 'smooth' });
                }
            }, 100);
        } catch (err: any) {
            const status = err?.response?.status;
            if (status === 401) {
                toast.error('Token đã hết hạn. Vui lòng kết nối lại tài khoản.');
            } else {
                const msg = err?.response?.data?.detail ?? err?.message ?? 'Không thể tải tin nhắn.';
                toast.error(msg);
            }
        }
        finally { setMsgsLoading(false); }
    };

    loadMessagesRef.current = async (conv: FbConversation) => loadMessages(conv);

    const markSelectedConversationRead = async () => {
        if (!selectedConv) return;
        const conv = selectedConv;
        setConversationActionLoading('read');
        try {
            if (conv._platform === 3) {
                const acc = igAccounts.find(a => a.id === conv._pageId);
                if (!acc) throw new Error('Không tìm thấy tài khoản Instagram.');
                await api.post(`/social/instagram/conversations/${conv.id}/mark-read`, null, {
                    params: { igAccountId: acc.accountIdentifier, recipientId: conv.participantId }
                });
            } else {
                const page = fbAccounts.find(p => p.id === conv._pageId);
                if (!page) throw new Error('Không tìm thấy Page Facebook.');
                await api.post(`/social/facebook/conversations/${conv.id}/mark-read`, null, {
                    params: { pageAccountId: page.accountIdentifier, recipientId: conv.participantId }
                });
            }
            markConversationReadLocally({ ...conv, unreadCount: 0 });
            toast.success('Đã đánh dấu hội thoại là đã đọc.');
        } catch (err: any) {
            const msg = err?.response?.data?.message || err?.response?.data?.detail || err?.message || 'Không thể đánh dấu đã đọc.';
            toast.error(msg);
        } finally {
            setConversationActionLoading(null);
        }
    };

    const deleteSelectedConversation = async () => {
        if (!selectedConv) return;
        const conv = selectedConv;
        const confirmed = window.confirm('Xóa đoạn hội thoại này khỏi hộp thư?');
        if (!confirmed) return;

        setConversationActionLoading('delete');
        try {
            let archivedOnMeta = false;
            if (conv._platform === 3) {
                const acc = igAccounts.find(a => a.id === conv._pageId);
                if (!acc) throw new Error('Không tìm thấy tài khoản Instagram.');
                const res = await api.delete(`/social/instagram/conversations/${conv.id}`, {
                    params: { igAccountId: acc.accountIdentifier }
                });
                archivedOnMeta = !!res.data?.archivedOnMeta;
            } else {
                const page = fbAccounts.find(p => p.id === conv._pageId);
                if (!page) throw new Error('Không tìm thấy Page Facebook.');
                const res = await api.delete(`/social/facebook/conversations/${conv.id}`, {
                    params: { pageAccountId: page.accountIdentifier }
                });
                archivedOnMeta = !res.data?.localOnly;
            }
            removeConversationLocally(conv);
            toast.success(archivedOnMeta
                ? 'Đã xóa hội thoại (đã ẩn trên Business Manager).'
                : 'Đã ẩn hội thoại khỏi hộp thư. Trên Business Manager vẫn còn (Meta không hỗ trợ xóa qua API).');
        } catch (err: any) {
            const msg = err?.response?.data?.message || err?.response?.data?.detail || err?.message || 'Không thể xóa hội thoại.';
            toast.error(msg);
        } finally {
            setConversationActionLoading(null);
        }
    };

    // Poll the active conversation every 5s — detects messages sent from other clients (mobile, etc.)
    useEffect(() => {
        if (!selectedConv) return;
        const conv = selectedConv;
        let inFlight = false;

        const fetchSilent = async () => {
            if (inFlight || loadingGuard.current['msgs']) return;
            inFlight = true;
            try {
                let loaded: FbMessage[];
                if (conv._platform === 3) {
                    const acc = igAccounts.find(a => a.id === conv._pageId);
                    if (!acc) return;
                    const res = await api.get(`/social/instagram/conversations/${conv.id}/messages`, {
                        params: { igAccountId: acc.accountIdentifier }
                    });
                    loaded = res.data || [];
                } else {
                    const page = fbAccounts.find(p => p.id === conv._pageId);
                    if (!page) return;
                    const res = await api.get(`/social/facebook/conversations/${conv.id}/messages`, {
                        params: { pageAccountId: page.accountIdentifier }
                    });
                    loaded = res.data || [];
                }
                setMessages(prev => {
                    const prevLastId = prev[prev.length - 1]?.id;
                    const newLastId = loaded[loaded.length - 1]?.id;
                    if (loaded.length === prev.length && prevLastId === newLastId) return prev;
                    return loaded;
                });
            } catch { /* silent — rate limit or network */ }
            finally { inFlight = false; }
        };

        const id = setInterval(fetchSilent, 5000);
        return () => clearInterval(id);
    }, [selectedConv?.id, fbAccounts, igAccounts]); // eslint-disable-line react-hooks/exhaustive-deps

    const sendMessage = async () => {
        if (!selectedConv || !msgText.trim()) return;
        const outgoingText = msgText.trim();
        setSendingMsg(true);
        try {
            if (selectedConv._platform === 3) {
                const acc = igAccounts.find(a => a.id === selectedConv._pageId);
                if (!acc) return;
                const recipientId = selectedConv.participantId
                    || messages
                        .filter(m => !m.isFromPage && m.fromId)
                        .sort((a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime())[0]?.fromId;
                if (!recipientId) {
                    toast.error('Không thể xác định người nhận. Vui lòng tải lại hộp thư.');
                    return;
                }
                const res = await api.post(`/social/instagram/conversations/${selectedConv.id}/reply`, {
                    igAccountId: acc.accountIdentifier,
                    recipientId,
                    message: outgoingText
                });
                if (res.data?.blocked) {
                    const detail = res.data?.metaBody ? ` Meta: ${res.data.metaBody}` : '';
                    toast.error((res.data.message || 'Không thể trả lời Instagram vì cuộc trò chuyện đã quá hạn cho phép của Meta.') + detail);
                    return;
                }
            } else {
                const page = fbAccounts.find(p => p.id === selectedConv._pageId);
                if (!page) return;
                await api.post(`/social/facebook/conversations/${selectedConv.id}/reply`, {
                    pageAccountId: page.accountIdentifier,
                    recipientId: selectedConv.participantId,
                    message: outgoingText
                });
            }
            const now = new Date().toISOString();
            if (selectedConv._platform === 3) {
                setIgConversations(prev => prev.map(c => c.id === selectedConv.id ? { ...c, snippet: outgoingText, updatedTime: now, unreadCount: 0 } : c));
            } else {
                setConversations(prev => prev.map(c => c.id === selectedConv.id ? { ...c, snippet: outgoingText, updatedTime: now, unreadCount: 0 } : c));
            }
            setSelectedConv(prev => prev?.id === selectedConv.id ? { ...prev, snippet: outgoingText, updatedTime: now, unreadCount: 0 } : prev);
            setMsgText('');
            loadMessages(selectedConv);
        } catch (err: any) {
            const rawMessage = err.response?.data?.message || err.response?.data?.detail || '';
            const isOutsideIgWindow = selectedConv._platform === 3
                && (rawMessage.includes('2534022')
                    || rawMessage.toLowerCase().includes('outside of allowed window')
                    || rawMessage.includes('ngoài khoảng thời gian cho phép'));
            toast.error(isOutsideIgWindow
                ? 'Không thể trả lời Instagram vì cuộc trò chuyện đã ngoài khung 24 giờ cho phép của Meta. Hãy trả lời trực tiếp trên Instagram hoặc chờ khách nhắn lại để mở lại phiên trả lời.'
                : rawMessage || 'Không thể gửi tin nhắn.');
        }
        finally { setSendingMsg(false); }
    };

    // ── Posts ──────────────────────────────────────────────────────────────────
    const loadSystemPosts = useCallback(async () => {
        if (loadingGuard.current['systemPosts']) return;

        // ── SWR: show cached posts immediately ──
        const cached = swrGet<SystemPost[]>('systemPosts');
        if (cached && cached.length > 0) {
            setSystemPosts(cached);
            setPostsLoading(false);
        }

        loadingGuard.current['systemPosts'] = true;
        if (!cached || cached.length === 0) setPostsLoading(true);
        setFbExistsMap({});
        try {
            const res = await api.get('/social/publishing/posts', { params: { page: 1, pageSize: 100 } });
            const items: SystemPost[] = res.data.items || [];
            swrSet('systemPosts', items);
            setSystemPosts(items);
            const fbIdsByAccount = items
                .flatMap(p => p.targets || [])
                .filter(t => t.platform === 1 && t.status === 2 && t.publishedPostId)
                .reduce<Record<string, string[]>>((acc, t) => {
                    acc[t.socialAccountId] = [...(acc[t.socialAccountId] || []), t.publishedPostId!];
                    return acc;
                }, {});
            const verifyRequests = Object.entries(fbIdsByAccount)
                .filter(([, postIds]) => postIds.length > 0)
                .map(([socialAccountId, postIds]) => api.post('/social/facebook/verify-posts', {
                    pageAccountId: socialAccountId,
                    postIds: Array.from(new Set(postIds)),
                }));
            const igIdsByAccount = items
                .flatMap(p => p.targets || [])
                .filter(t => t.platform === 3 && t.status === 2 && t.publishedPostId)
                .reduce<Record<string, string[]>>((acc, t) => {
                    acc[t.socialAccountId] = [...(acc[t.socialAccountId] || []), t.publishedPostId!];
                    return acc;
                }, {});
            const igVerifyRequests = Object.entries(igIdsByAccount)
                .filter(([, mediaIds]) => mediaIds.length > 0)
                .map(([socialAccountId, mediaIds]) => api.post('/social/instagram/verify-media', {
                    pageAccountId: socialAccountId,
                    postIds: Array.from(new Set(mediaIds)),
                }));
            const allVerifyRequests = [...verifyRequests, ...igVerifyRequests];
            if (allVerifyRequests.length > 0) {
                setVerifying(true);
                try {
                    const results = await Promise.allSettled(allVerifyRequests);
                    const exists = results.reduce<Record<string, boolean>>((acc, r) => {
                        if (r.status === 'fulfilled') Object.assign(acc, r.value.data || {});
                        return acc;
                    }, {});
                    setFbExistsMap(exists);
                } catch { /* silent */ } finally { setVerifying(false); }
            }
        } catch { toast.error('Không thể tải danh sách bài.'); }
        finally { setPostsLoading(false); loadingGuard.current['systemPosts'] = false; }
    }, []);

    const sameFacebookPostId = (a?: string | null, b?: string | null) => {
        if (!a || !b) return false;
        return a === b || normalizeFacebookPostId(a) === normalizeFacebookPostId(b);
    };

    const reconcileFbCommentCounts = useCallback(async (posts: FbPagePost[], cacheKey?: string) => {
        const postsByPage = posts.reduce<Record<string, string[]>>((acc, post) => {
            if (!post._pageAccountIdentifier || !post.id) return acc;
            acc[post._pageAccountIdentifier] = [...(acc[post._pageAccountIdentifier] || []), post.id];
            return acc;
        }, {});
        const requests = Object.entries(postsByPage)
            .filter(([, postIds]) => postIds.length > 0)
            .map(([pageAccountIdentifier, postIds]) =>
                api.post(`/social/facebook/${pageAccountIdentifier}/comment-counts`, {
                    postIds: Array.from(new Set(postIds)).slice(0, 100),
                }).then(res => res.data as Record<string, number>)
            );
        if (requests.length === 0) return;

        const results = await Promise.allSettled(requests);
        const counts = results.reduce<Record<string, number>>((acc, result) => {
            if (result.status === 'fulfilled') Object.assign(acc, result.value);
            return acc;
        }, {});
        if (Object.keys(counts).length === 0) return;

        const readCount = (postId: string) => {
            const exact = counts[postId];
            if (typeof exact === 'number') return exact;
            const normalized = normalizeFacebookPostId(postId);
            const matched = Object.entries(counts).find(([id]) => normalizeFacebookPostId(id) === normalized);
            return matched ? matched[1] : undefined;
        };

        setFbPagePosts(prev => {
            let changed = false;
            const updated = prev.map(post => {
                const count = readCount(post.id);
                if (typeof count !== 'number' || post.commentCount === count) return post;
                changed = true;
                return { ...post, commentCount: count };
            });
            if (changed && cacheKey) swrSet(cacheKey, updated);
            return changed ? updated : prev;
        });
        setDetailPost(prev => {
            if (!prev) return prev;
            const count = readCount(prev.id);
            return typeof count === 'number' && prev.commentCount !== count
                ? { ...prev, commentCount: count }
                : prev;
        });
    }, []);

    const loadFbPagePosts = useCallback(async () => {
        const targetFbAccounts = selectedInboxAccounts.length > 0
            ? fbAccounts.filter(account => selectedInboxAccounts.includes(account.id))
            : fbAccounts;
        if (targetFbAccounts.length === 0) { setFbPagePosts([]); return; }
        if (loadingGuard.current['fbPagePosts']) return;

        // ── SWR: show cache immediately, refresh in background ──
        const cacheKey = `fbPosts_${targetFbAccounts.map(a => a.accountIdentifier).join('_')}_${dateRange}_${customDateFrom}_${customDateTo}`;
        const cached = swrGet<FbPagePost[]>(cacheKey);
        if (cached && cached.length > 0) {
            setFbPagePosts(cached);
            setFbPostsLoading(false); // no spinner when data already visible
        }

        loadingGuard.current['fbPagePosts'] = true;
        if (!cached || cached.length === 0) setFbPostsLoading(true);

        const tz = getReportingTimezone();
        const days = dateRange === '7days' ? 7 : dateRange === '28days' ? 28 : dateRange === '90days' ? 90 : undefined;
        let sinceTs: number | undefined;
        if (dateRange === 'custom') {
            sinceTs = Math.floor(new Date(customDateFrom + 'T00:00:00').getTime() / 1000);
        } else if (days !== undefined) {
            const since = new Date();
            since.setDate(since.getDate() - days);
            const ymd = formatDateAsYmdInTimeZone(since, tz);
            sinceTs = Math.floor(new Date(ymd + 'T00:00:00').getTime() / 1000);
        }
        const insightsPeriodParam = dateRange === 'custom' ? undefined
            : dateRange !== 'all' ? dateRange : undefined;
        const insightsSinceUnixParam = dateRange === 'custom' ? sinceTs : undefined;
        try {
            const results = await Promise.allSettled(
                targetFbAccounts.map(page =>
                    api.get(`/social/facebook/${page.accountIdentifier}/published-posts`, {
                        params: {
                            // For non-all ranges: use cursor-based pagination (no 'since') to get newest posts first.
                            // Facebook's 'since' switches to time-based pagination (oldest-first), which causes
                            // recent posts to be cut off when limit is hit. Filter by date client-side instead.
                            limit: dateRange === 'all' ? 0 : 100,
                            all: dateRange === 'all',
                            ...(insightsPeriodParam ? { insightsPeriod: insightsPeriodParam } : {}),
                            ...(insightsSinceUnixParam ? { insightsSinceUnix: insightsSinceUnixParam } : {}),
                        }
                    }).then(res => ({
                        pageId: page.id,
                        pageAccountIdentifier: page.accountIdentifier,
                        pageName: page.accountName,
                        items: ((res.data?.items ?? res.data) as FbPagePost[]).map((p: FbPagePost) => ({
                            ...p, _pageId: page.id, _pageAccountIdentifier: page.accountIdentifier, _pageName: page.accountName
                        })),
                        nextCursor: res.data?.nextCursor ?? null,
                    }))
                )
            );
            const failures = results.filter(r => r.status === 'rejected');
            if (failures.length > 0 && results.every(r => r.status === 'rejected')) {
                const firstErr = failures[0] as PromiseRejectedResult;
                const detail = firstErr.reason?.response?.data?.detail || firstErr.reason?.message || 'Không thể tải bài viết từ Facebook.';
                toast.error(detail);
            }
            const cursors: Record<string, string | null> = {};
            const all: FbPagePost[] = [];
            for (const r of results) {
                if (r.status !== 'fulfilled') continue;
                all.push(...r.value.items);
                cursors[r.value.pageAccountIdentifier] = r.value.nextCursor;
            }
            all.sort((a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime());
            // Apply date filter client-side so cursor-based order (newest first) is preserved
            const sinceDateMs = sinceTs ? sinceTs * 1000 : 0;
            const filtered = sinceDateMs > 0
                ? all.filter(p => new Date(p.createdTime).getTime() >= sinceDateMs)
                : all;
            setFbPagePosts(filtered);
            setFbPostNextCursors(cursors);
            if (filtered.length > 0) swrSet(cacheKey, filtered); // persist for next visit
            void reconcileFbCommentCounts(filtered, cacheKey);
        } catch {
            if (!cached || cached.length === 0) toast.error('Không thể tải bài viết từ Facebook.');
        } finally {
            setFbPostsLoading(false);
            loadingGuard.current['fbPagePosts'] = false;
        }
    }, [fbAccounts, selectedInboxAccounts, dateRange, customDateFrom, customDateTo, reconcileFbCommentCounts]);

    loadFbPagePostsRef.current = loadFbPagePosts;

    const loadMoreFbPosts = async () => {
        if (loadingMorePosts) return;
        setLoadingMorePosts(true);
        try {
            const results = await Promise.allSettled(
                (selectedInboxAccounts.length > 0
                    ? fbAccounts.filter(account => selectedInboxAccounts.includes(account.id))
                    : fbAccounts)
                    .filter(page => fbPostNextCursors[page.accountIdentifier])
                    .map(page =>
                        api.get(`/social/facebook/${page.accountIdentifier}/published-posts`, {
                            params: { limit: 50, after: fbPostNextCursors[page.accountIdentifier] }
                        }).then(res => ({
                            pageAccountIdentifier: page.accountIdentifier,
                            items: ((res.data?.items ?? res.data) as FbPagePost[]).map((p: FbPagePost) => ({
                                ...p, _pageId: page.id, _pageAccountIdentifier: page.accountIdentifier, _pageName: page.accountName
                            })),
                            nextCursor: res.data?.nextCursor ?? null,
                        }))
                    )
            );
            const cursors = { ...fbPostNextCursors };
            const newPosts: FbPagePost[] = [];
            for (const r of results) {
                if (r.status !== 'fulfilled') continue;
                newPosts.push(...r.value.items);
                cursors[r.value.pageAccountIdentifier] = r.value.nextCursor;
            }
            setFbPagePosts(prev => {
                const combined = [...prev, ...newPosts];
                combined.sort((a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime());
                void reconcileFbCommentCounts(newPosts);
                return combined;
            });
            setFbPostNextCursors(cursors);
        } catch {
            toast.error('Không thể tải thêm bài viết.');
        } finally {
            setLoadingMorePosts(false);
        }
    };

    const loadIgMedia = useCallback(async () => {
        const targetIgAccounts = selectedInboxAccounts.length > 0
            ? igAccounts.filter(account => selectedInboxAccounts.includes(account.id))
            : igAccounts;
        if (targetIgAccounts.length === 0) { setIgMedia([]); return; }
        if (loadingGuard.current['igMedia']) return;

        // ── SWR: show cache immediately ──
        const cacheKey = `igMedia_${targetIgAccounts.map(a => a.id).join('_')}`;
        const cached = swrGet<IgMedia[]>(cacheKey);
        if (cached && cached.length > 0) {
            setIgMedia(cached);
            setIgMediaLoading(false);
        }

        loadingGuard.current['igMedia'] = true;
        if (!cached || cached.length === 0) setIgMediaLoading(true);
        try {
            const results = await Promise.allSettled(
                targetIgAccounts.map(account =>
                    api.get(`/social/instagram/${account.accountIdentifier}/media`)
                        .then(res => (res.data as IgMedia[]).map(item => ({
                            ...item,
                            _accountId: account.id,
                            _accountName: account.accountName,
                        })))
                )
            );
            const all: IgMedia[] = results
                .filter(r => r.status === 'fulfilled')
                .flatMap(r => (r as PromiseFulfilledResult<IgMedia[]>).value)
                .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
            setIgMedia(all);
            if (all.length > 0) swrSet(cacheKey, all);
        } catch {
            if (!cached || cached.length === 0) toast.error('Không thể tải nội dung Instagram.');
        } finally {
            setIgMediaLoading(false);
            loadingGuard.current['igMedia'] = false;
        }
    }, [igAccounts, selectedInboxAccounts]);

    const loadPageInsights = useCallback(async () => {
        const targetFbAccounts = selectedInboxAccounts.length > 0
            ? fbAccounts.filter(account => selectedInboxAccounts.includes(account.id))
            : fbAccounts;
        if (targetFbAccounts.length === 0) return;
        const page = targetFbAccounts[0];
        setPageInsightsLoading(true);
        try {
            const tz = getReportingTimezone();
            const days = dateRange === '7days' ? 7 : dateRange === '28days' ? 28 : 90;
            const since = new Date();
            since.setDate(since.getDate() - days);
            const sinceStr = formatDateAsYmdInTimeZone(since, tz);
            const untilStr = formatDateAsYmdInTimeZone(new Date(), tz);
            const res = await api.get(`/social/facebook/${page.accountIdentifier}/page-insights`, {
                params: { since: sinceStr, until: untilStr }
            });
            setPageInsights(res.data || []);
        } catch {
            toast.error('Không thể tải insights trang.');
        } finally {
            setPageInsightsLoading(false);
        }
    }, [fbAccounts, selectedInboxAccounts, dateRange]);

    // Load system posts once when entering posts tab
    useEffect(() => {
        if (tab !== 'posts') return;
        loadSystemPosts();
    }, [tab, loadSystemPosts]);

    // Load FB page posts: reset guard so date/filter changes always refresh data
    useEffect(() => {
        loadingGuard.current['fbPagePosts'] = false;
        loadingGuard.current['igMedia'] = false;
    }, [dateRange, customDateFrom, customDateTo, selectedInboxAccounts]);

    // Load FB page posts when entering posts tab OR when date range changes
    useEffect(() => {
        if (tab === 'posts') {
            loadFbPagePosts();
        }
    }, [tab, loadFbPagePosts]);

    // Load IG media when entering posts tab (only once per tab visit)
    useEffect(() => {
        if (tab === 'posts') {
            loadIgMedia();
        }
    }, [tab, loadIgMedia]);

    // Load FB posts for inbox comments tab (only if not already loaded)
    useEffect(() => {
        if (tab === 'inbox' && inboxSource === 'comments_fb') {
            loadFbPagePosts();
        }
    }, [tab, inboxSource, loadFbPagePosts]);

    useEffect(() => {
        if (tab === 'posts' && contentSubView === 'insights') loadPageInsights();
    }, [tab, contentSubView, loadPageInsights]);

    const markTargetDeleted = (postId: string, platform: number, publishedPostId?: string) => {
        if (publishedPostId) setFbExistsMap(prev => ({ ...prev, [publishedPostId]: false }));
        setSystemPosts(prev => prev.map(p =>
            p.id === postId
                ? { ...p, targets: p.targets?.map(t => t.platform === platform ? { ...t, status: 4 } : t) }
                : p
        ));
    };

    const deleteFromSocialTarget = async (post: SystemPost, platform: 1 | 3) => {
        const target = post.targets?.find(t => t.platform === platform && t.status === 2 && t.publishedPostId);
        const publishedPostId = target?.publishedPostId;
        const label = platform === 1 ? 'Facebook' : 'Instagram';
        if (!target || !publishedPostId) { toast.error(`Khong tim thay ID bai viet ${label}.`); return; }
        const account = allAccounts.find(a => a.id === target.socialAccountId);
        if (!account || !confirm(`Xoa bai viet nay khoi ${label}?`)) return;
        setDeletingPostId(post.id);
        try {
            if (platform === 1) {
                await api.delete(`/social/facebook/posts/${publishedPostId}`, { params: { pageAccountId: account.id } });
            } else {
                await api.delete(`/social/instagram/media/${publishedPostId}`, { params: { accountId: account.id } });
                setIgMedia(prev => prev.filter(item => item.id !== publishedPostId));
                swrDel('igMedia_');
            }
            toast.success(`Da xoa bai viet khoi ${label}!`);
            swrDel('systemPosts');
            markTargetDeleted(post.id, platform, publishedPostId);
        } catch (err: any) {
            toast.error(err.response?.data?.message || `Khong the xoa bai viet ${label}.`);
        } finally {
            setDeletingPostId(null);
        }
    };

    const deletePublishedFromFacebook = async (post: FbPagePost) => {
        const page = fbAccounts.find(a => a.id === post._pageId || a.accountIdentifier === post._pageAccountIdentifier);
        if (!page || !confirm('Xoa bai viet nay khoi Facebook?')) return;
        setDeletingPostId(post.id);
        try {
            await api.delete(`/social/facebook/posts/${post.id}`, { params: { pageAccountId: page.id } });
            toast.success('Da xoa bai viet khoi Facebook!');
            setFbExistsMap(prev => ({ ...prev, [post.id]: false }));
            setFbPagePosts(prev => prev.filter(item => item.id !== post.id));
            swrDel('fbPosts_');
            swrDel('systemPosts');
            setSystemPosts(prev => prev.map(p => ({
                ...p,
                targets: p.targets?.map(t => t.platform === 1 && t.publishedPostId === post.id ? { ...t, status: 4 } : t)
            })));
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Khong the xoa bai viet Facebook.');
        } finally {
            setDeletingPostId(null);
        }
    };

    const updateCommentTree = (items: FbComment[], commentId: string, updater: (comment: FbComment) => FbComment): FbComment[] =>
        items.map(c => c.id === commentId
            ? updater(c)
            : { ...c, replies: c.replies ? updateCommentTree(c.replies, commentId, updater) : c.replies });

    const removeCommentFromTree = (items: FbComment[], commentId: string): FbComment[] =>
        items
            .filter(c => c.id !== commentId)
            .map(c => ({ ...c, replies: c.replies ? removeCommentFromTree(c.replies, commentId) : c.replies }));

    const getSystemPostPreviewUrl = (post?: SystemPost | null) => {
        if (!post) return '';
        if (post.featuredImageUrl) return resolveMediaUrl(post.featuredImageUrl);
        if (!post.mediaJson) return '';
        try {
            const media = JSON.parse(post.mediaJson) as ComposeMediaItem[];
            if (!Array.isArray(media)) return '';
            const image = media.find(item => item.mediaType === 'image' && item.url) ?? media.find(item => item.url);
            return image?.url ? resolveMediaUrl(image.url) : '';
        } catch {
            return '';
        }
    };

    const getFallbackImageForFbPost = (post: FbPagePost) => {
        const fbId = normalizeFacebookPostId(post.id);
        const source = systemPosts.find(item => (item.targets || []).some(target => {
            if (target.platform !== 1 || !target.publishedPostId) return false;
            const targetId = normalizeFacebookPostId(target.publishedPostId);
            if (target.publishedPostId === post.id || targetId === fbId) return true;
            return !!target.publishedUrl && !!fbId && target.publishedUrl.includes(fbId);
        }));
        return getSystemPostPreviewUrl(source);
    };

    const getCommentThreadFromSystemPost = (post: SystemPost): CommentThreadContext | null => {
        const fbTarget = post.targets?.find(t => t.platform === 1);
        const fbPostId = fbTarget?.publishedPostId;
        if (!fbPostId || !fbTarget) return null;
        const page = fbAccounts.find(a => a.id === fbTarget.socialAccountId) ?? fbAccounts[0];
        if (!page?.accountIdentifier) return null;
        return {
            id: post.id,
            content: post.content || post.title || fbPostId,
            facebookPostId: fbPostId,
            pageAccountIdentifier: page.accountIdentifier,
            pageName: page.accountName,
            permalink: fbTarget.publishedUrl
        };
    };

    const getCommentThreadFromFacebookPost = (post: FbPagePost): CommentThreadContext | null => {
        const pageAccountIdentifier = post._pageAccountIdentifier
            ?? fbAccounts.find(a => a.id === post._pageId)?.accountIdentifier
            ?? fbAccounts[0]?.accountIdentifier;
        if (!pageAccountIdentifier) return null;
        return {
            id: post.id,
            content: post.message || post.story || 'Bài viết Facebook',
            facebookPostId: post.id,
            pageAccountIdentifier,
            pageName: post._pageName,
            permalink: post.permalink
        };
    };

    const loadComments = async (threadOrPost: CommentThreadContext | SystemPost | FbPagePost) => {
        const thread = 'facebookPostId' in threadOrPost
            ? threadOrPost
            : 'createdAtUtc' in threadOrPost
                ? getCommentThreadFromSystemPost(threadOrPost)
                : getCommentThreadFromFacebookPost(threadOrPost);
        if (!thread?.facebookPostId) { toast.error('Không có ID bài Facebook để tải comment.'); return; }
        if (!thread.pageAccountIdentifier) { toast.error('Không tìm thấy Fanpage để đồng bộ comment.'); return; }
        setSelectedPost(thread);
        setSelectedComments(new Set());
        setReplyingTo(null);
        setReplyText('');
        setCommentsLoading(true);
        setComments([]);
        try {
            const res = await api.get(`/social/facebook/posts/${thread.facebookPostId}/comments`, {
                params: { pageAccountId: thread.pageAccountIdentifier }
            });
            const loadedComments = res.data || [];
            setComments(loadedComments);
            const loadedCount = flattenComments(loadedComments).length;
            setFbPagePosts(prev => prev.map(p => p.id === thread.facebookPostId
                || sameFacebookPostId(p.id, thread.facebookPostId)
                ? { ...p, commentCount: loadedCount }
                : p));
            setDetailPost(prev => prev && sameFacebookPostId(prev.id, thread.facebookPostId)
                ? { ...prev, commentCount: loadedCount }
                : prev);
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Không thể tải comment.');
        }
        finally { setCommentsLoading(false); }
    };

    loadCommentsRef.current = async (thread: CommentThreadContext) => loadComments(thread);

    // Cập nhật handler mỗi render để luôn dùng fbAccounts/igAccounts mới nhất
    handleRealtimeEventRef.current = (evtData: any) => {
        const field: string | null = evtData?.field ?? null;
        const object: string = evtData?.object ?? 'page';
        const payload = evtData?.payload;
        if (!payload) return;

        const readWebhookAuthor = (value: any) => {
            const from = value?.from ?? {};
            return {
                id: from?.id ?? value?.sender_id ?? value?.user_id ?? value?.commenter_id ?? value?.actor_id ?? value?.author_id,
                name: from?.name ?? value?.sender_name ?? value?.user_name ?? value?.commenter_name ?? value?.actor_name ?? value?.author_name ?? value?.username ?? value?.name,
                picture: from?.picture?.data?.url ?? from?.picture?.url ?? value?.profile_pic ?? value?.profile_picture_url ?? value?.picture,
            };
        };

        const isIg = object === 'instagram';
        const entries: any[] = payload?.entry ?? [];

        // ── Tin nhắn / DM mới ──────────────────────────────────────────────
        if (field === 'messages') {
            for (const entry of entries) {
                const entryId: string = entry?.id ?? ''; // page/ig-account id from webhook
                const messaging: any[] = entry?.messaging ?? [];
                for (const msgEvt of messaging) {
                    const msgData = msgEvt?.message;
                    if (!msgData) continue; // skip delivery/read receipts

                    const senderId: string = msgEvt?.sender?.id ?? '';
                    const recipientId: string = msgEvt?.recipient?.id ?? '';
                    const messageId: string = msgData?.mid ?? `rt_${Date.now()}`;
                    const messageText: string = msgData?.text
                        ?? (msgData?.attachments?.length ? '[Đính kèm]' : '');
                    const tsRaw: number = msgEvt?.timestamp ?? Date.now();
                    const ts = new Date(tsRaw < 1e12 ? tsRaw * 1000 : tsRaw).toISOString();

                    const accounts = isIg ? igAccounts : fbAccounts;
                    const fromPage = accounts.some(a => a.accountIdentifier === senderId || a.accountIdentifier === entryId && senderId === entryId);
                    const participantId = fromPage ? recipientId : senderId;

                    // Match: by participantId, or by entryId → page account
                    const pageAccount = accounts.find(a =>
                        a.accountIdentifier === recipientId ||
                        a.accountIdentifier === senderId ||
                        a.accountIdentifier === entryId
                    );

                    const updateList = (prev: FbConversation[]): FbConversation[] => {
                        const idx = prev.findIndex(c =>
                            (participantId && c.participantId === participantId) ||
                            (pageAccount && c._pageId === pageAccount.id && (!c.participantId || c.participantId === participantId))
                        );
                        if (idx === -1) return prev;
                        const conv = prev[idx];
                        const isViewing = selectedConvRef.current?.id === conv.id;
                        const updated: FbConversation = {
                            ...conv,
                            snippet: messageText || conv.snippet,
                            updatedTime: ts,
                            unreadCount: fromPage || isViewing ? (conv.unreadCount || 0) : (conv.unreadCount || 0) + 1,
                        };
                        const next = [...prev];
                        next.splice(idx, 1);
                        return [updated, ...next];
                    };

                    if (isIg) setIgConversations(updateList);
                    else setConversations(updateList);

                    // Append vào messages nếu cuộc hội thoại đang mở
                    const openConv = selectedConvRef.current;
                    const convMatches = openConv && openConv._platform === (isIg ? 3 : 1) && (
                        (participantId && openConv.participantId === participantId) ||
                        (pageAccount && openConv._pageId === pageAccount.id)
                    );
                    if (convMatches) {
                        setMessages(prev => {
                            if (prev.some(m => m.id === messageId)) return prev;
                            return [...prev, {
                                id: messageId,
                                message: messageText || undefined,
                                createdTime: ts,
                                fromId: senderId,
                                fromName: fromPage ? undefined : openConv!.participantName,
                                isFromPage: fromPage,
                            }];
                        });
                    }
                }
            }

            // Luôn reload inbox để đảm bảo sidebar đồng bộ (kể cả khi không match được)
            setTimeout(() => {
                if (isIg) {
                    swrDel('igInbox_');
                    loadingGuard.current['igInbox'] = false;
                    loadIgInboxRef.current();
                } else {
                    swrDel('fbInbox_');
                    loadingGuard.current['inbox'] = false;
                    loadInboxRef.current();
                }
            }, 800);
            return;
        }

        // ── Bình luận mới ──────────────────────────────────────────────────
        const hasFeedChange = entries.some(entry =>
            ((entry?.changes ?? []) as any[]).some(change => change?.field === 'feed'));
        if (field === 'feed' || hasFeedChange) {
            for (const entry of entries) {
                for (const change of (entry?.changes ?? []) as any[]) {
                    const value = change?.value;
                    if (!value || value?.item !== 'comment' || value?.verb !== 'add') continue;

                    const postId: string = value?.post_id ?? '';
                    const commentId: string = value?.comment_id ?? `rt_${Date.now()}`;
                    const commentText: string = value?.message ?? '';
                    const webhookAuthor = readWebhookAuthor(value);
                    const fromId: string | undefined = webhookAuthor.id;
                    const fromName: string | undefined = webhookAuthor.name;
                    const fromPicture: string | undefined = webhookAuthor.picture;
                    const parentId: string | undefined = value?.parent_id;
                    const createdTime = new Date((value?.created_time ?? Math.floor(Date.now() / 1000)) * 1000).toISOString();
                    const incomingComment: FbComment = {
                        id: commentId,
                        message: commentText,
                        fromId,
                        fromName,
                        fromPicture,
                        parentId,
                        createdTime,
                        isHidden: false,
                        likeCount: 0,
                        replies: [],
                    };

                    // Cập nhật comment count trong post list
                    setFbPagePosts(prev => prev.map(p =>
                        sameFacebookPostId(p.id, postId)
                            ? { ...p, commentCount: (p.commentCount ?? 0) + 1 }
                            : p
                    ));

                    // Thêm comment vào list nếu bài đang mở
                    const openPost = selectedPostRef.current;
                    if (openPost?.facebookPostId && (
                        sameFacebookPostId(openPost.facebookPostId, postId)
                    )) {
                        setComments(prev => {
                            if (flattenComments(prev).some(c => c.id === commentId)) return prev;
                            if (parentId) {
                                const hasParent = flattenComments(prev).some(c => c.id === parentId);
                                if (hasParent) {
                                    return updateCommentTree(prev, parentId, c => ({
                                        ...c,
                                        replies: [...(c.replies ?? []), incomingComment],
                                    }));
                                }
                            }
                            return [incomingComment, ...prev];
                        });

                        window.setTimeout(() => {
                            const latestOpenPost = selectedPostRef.current;
                            if (latestOpenPost?.facebookPostId) {
                                loadCommentsRef.current(latestOpenPost);
                            }
                        }, 120);
                    }
                }
            }
            return;
        }

        // ── Fallback: refresh nhẹ cho các event khác ───────────────────────
        if (realtimeRefreshTimerRef.current) clearTimeout(realtimeRefreshTimerRef.current);
        realtimeRefreshTimerRef.current = setTimeout(async () => {
            swrDel('fbInbox_');
            swrDel('igInbox_');
            loadingGuard.current['inbox'] = false;
            loadingGuard.current['igInbox'] = false;
            await Promise.allSettled([
                fbAccounts.length > 0 ? loadInboxRef.current() : Promise.resolve(),
                igAccounts.length > 0 ? loadIgInboxRef.current() : Promise.resolve(),
            ]);
        }, 300);
    };

    useEffect(() => {
        const token = localStorage.getItem('token');
        if (!token) return;

        const controller = new AbortController();

        const connect = async () => {
            let retryDelay = 300;

            while (!controller.signal.aborted) {
                try {
                    const res = await fetch(`${API_BASE_URL}/api/social/realtime/stream`, {
                        headers: { Authorization: `Bearer ${token}` },
                        signal: controller.signal,
                    });

                    if (!res.ok || !res.body) {
                        setRealtimeConnected(false);
                        await new Promise(r => setTimeout(r, retryDelay));
                        retryDelay = Math.min(retryDelay * 2, 3000);
                        continue;
                    }

                    setRealtimeConnected(true);
                    retryDelay = 300;

                    const reader = res.body.getReader();
                    const decoder = new TextDecoder();
                    let buffer = '';

                    while (!controller.signal.aborted) {
                        const { value, done } = await reader.read();
                        if (done) break;
                        buffer += decoder.decode(value, { stream: true });
                        const chunks = buffer.split('\n\n');
                        buffer = chunks.pop() ?? '';

                        for (const chunk of chunks) {
                            const data = chunk
                                .split('\n')
                                .filter(line => line.startsWith('data:'))
                                .map(line => line.slice(5).trim())
                                .join('\n');
                            if (!data) continue;
                            try {
                                handleRealtimeEventRef.current(JSON.parse(data));
                            } catch {
                                // keep-alive hoặc frame không hợp lệ
                            }
                        }
                    }
                } catch {
                    // ignore
                }

                if (!controller.signal.aborted) {
                    setRealtimeConnected(false);
                    await new Promise(r => setTimeout(r, retryDelay));
                    retryDelay = Math.min(retryDelay * 2, 3000);
                }
            }
        };

        connect();

        return () => {
            controller.abort();
            setRealtimeConnected(false);
            if (realtimeRefreshTimerRef.current) {
                clearTimeout(realtimeRefreshTimerRef.current);
                realtimeRefreshTimerRef.current = null;
            }
        };
    }, []);

    const openPostDetail = async (post: FbPagePost) => {
        const pageAccountIdentifier = post._pageAccountIdentifier
            ?? fbAccounts.find(a => a.id === post._pageId)?.accountIdentifier
            ?? fbAccounts[0]?.accountIdentifier;
        if (!pageAccountIdentifier) {
            toast.error('Không tìm thấy Fanpage để tải chi tiết bài viết.');
            return;
        }

        const fallbackImage = getFallbackImageForFbPost(post);
        setDetailPost(fallbackImage && !post.fullPicture ? { ...post, fullPicture: fallbackImage } : post);
        setDetailPage({
            id: post._pageId || '',
            accountName: post._pageName || 'Facebook Page',
            accountIdentifier: pageAccountIdentifier,
            avatarUrl: fbAccounts.find(a => a.accountIdentifier === pageAccountIdentifier)?.avatarUrl ?? null,
        });
        setSelectedPost(getCommentThreadFromFacebookPost(post));
        setDetailLoading(true);
        setDetailFromCache(false);
        setDetailCacheError(null);
        setInsightHistory([]);
        setComments([]);
        try {
            const res = await api.get<FbPostDetailResponse>(`/social/facebook/posts/${post.id}/detail`, {
                params: { pageAccountId: pageAccountIdentifier }
            });
            const nextPost = {
                ...res.data.post,
                fullPicture: res.data.post.fullPicture || fallbackImage || post.fullPicture,
                _pageId: res.data.page.id,
                _pageName: res.data.page.accountName,
                _pageAccountIdentifier: res.data.page.accountIdentifier,
            };
            setDetailPost(nextPost);
            setDetailPage(res.data.page);
            setSelectedPost(getCommentThreadFromFacebookPost(nextPost));
            setComments(res.data.comments || []);
            setDetailFromCache(res.data.fromCache ?? false);
            setDetailCacheError(res.data.cacheError ?? null);
            setFbPagePosts(prev => prev.map(item => sameFacebookPostId(item.id, nextPost.id) ? { ...item, ...nextPost } : item));
        } catch (err: any) {
            const status = err.response?.status;
            if (status === 502) {
                toast('Không thể lấy dữ liệu mới từ Facebook. Đang hiển thị dữ liệu đã lưu.', { icon: '⚠️' });
                setDetailFromCache(true);
                setDetailCacheError(err.response?.data?.detail || 'Facebook API không phản hồi.');
            } else {
                toast.error(err.response?.data?.detail || err.response?.data?.message || 'Không thể tải chi tiết bài viết.');
            }
        } finally {
            setDetailLoading(false);
        }

        setInsightHistoryLoading(true);
        try {
            const histRes = await api.get<FbInsightHistory[]>(`/social/facebook/posts/${post.id}/insight-history`, {
                params: { pageAccountId: pageAccountIdentifier }
            });
            setInsightHistory(histRes.data || []);
        } catch {
            // insight history is optional; silent fail
        } finally {
            setInsightHistoryLoading(false);
        }
    };

    const closePostDetail = () => {
        setDetailPost(null);
        setDetailPage(null);
        setSelectedPost(null);
        setComments([]);
        setReplyingTo(null);
        setReplyText('');
        setDetailNewComment('');
        setDetailFromCache(false);
        setDetailCacheError(null);
        setInsightHistory([]);
    };

    const likeDetailPost = async () => {
        if (!detailPost?._pageAccountIdentifier) return;
        setDetailLiking(true);
        try {
            await api.post(`/social/facebook/posts/${detailPost.id}/like`, {
                pageAccountId: detailPost._pageAccountIdentifier
            });
            const updated = {
                ...detailPost,
                likeCount: (detailPost.likeCount ?? 0) + 1,
                reactions: (detailPost.reactions ?? detailPost.likeCount ?? 0) + 1,
                engagements: (detailPost.engagements ?? 0) + 1,
            };
            setDetailPost(updated);
            setFbPagePosts(prev => prev.map(item => sameFacebookPostId(item.id, updated.id) ? { ...item, ...updated } : item));
            toast.success('Đã thích bài viết.');
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Không thể thích bài viết.');
        } finally {
            setDetailLiking(false);
        }
    };

    const commentOnDetailPost = async () => {
        if (!detailPost?._pageAccountIdentifier || !detailNewComment.trim()) return;
        setDetailCommenting(true);
        const text = detailNewComment.trim();
        try {
            const res = await api.post(`/social/facebook/posts/${detailPost.id}/comments`, {
                pageAccountId: detailPost._pageAccountIdentifier,
                message: text
            });
            const returned = res.data || {};
            const newComment: FbComment = {
                id: returned.id ?? `tmp-${Date.now()}`,
                message: returned.message ?? text,
                isHidden: returned.isHidden ?? false,
                createdTime: returned.createdTime ?? new Date().toISOString(),
                fromId: returned.fromId ?? detailPost._pageAccountIdentifier,
                fromName: returned.fromName ?? detailPage?.accountName ?? 'Trang',
                fromPicture: returned.fromPicture ?? detailPage?.avatarUrl ?? undefined,
            };
            setComments(prev => [newComment, ...prev]);
            const updated = {
                ...detailPost,
                commentCount: (detailPost.commentCount ?? 0) + 1,
                engagements: (detailPost.engagements ?? 0) + 1,
            };
            setDetailPost(updated);
            setFbPagePosts(prev => prev.map(item => item.id === updated.id ? { ...item, ...updated } : item));
            const ck = `fbPosts_${fbAccounts.map(a => a.accountIdentifier).join('_')}_${dateRange}_${customDateFrom}_${customDateTo}`;
            const cv = swrGet<FbPagePost[]>(ck);
            if (cv) swrSet(ck, cv.map(item => sameFacebookPostId(item.id, updated.id) ? { ...item, ...updated } : item));
            setDetailNewComment('');
            toast.success('Đã bình luận bài viết.');
            window.setTimeout(() => {
                const openPost = selectedPostRef.current;
                if (openPost?.facebookPostId === detailPost.id) loadCommentsRef.current(openPost);
            }, 250);
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Không thể bình luận.');
        } finally {
            setDetailCommenting(false);
        }
    };

    const replyComment = async (commentId: string) => {
        if (!selectedPost || !replyText.trim()) return;
        setSendingReply(true);
        const text = replyText.trim();
        try {
            const res = await api.post(`/social/facebook/comments/${commentId}/reply`, {
                pageAccountId: selectedPost.pageAccountIdentifier, message: text
            });
            const pageAccount = fbAccounts.find(a => a.accountIdentifier === selectedPost.pageAccountIdentifier);
            const returned = res.data || {};
            const newReply: FbComment = {
                id: returned.id ?? `tmp-${Date.now()}`,
                message: returned.message ?? text,
                isHidden: returned.isHidden ?? false,
                createdTime: returned.createdTime ?? new Date().toISOString(),
                fromId: returned.fromId ?? selectedPost.pageAccountIdentifier,
                fromName: returned.fromName ?? selectedPost.pageName ?? pageAccount?.accountName ?? 'Trang',
                fromPicture: returned.fromPicture ?? pageAccount?.avatarUrl ?? undefined,
                parentId: returned.parentId ?? commentId,
            };
            setComments(prev => updateCommentTree(prev, commentId, c => ({
                ...c,
                replies: [...(c.replies ?? []), newReply],
            })));
            // Increment commentCount on the post (reply counts toward total)
            const postId = selectedPost.facebookPostId;
            setFbPagePosts(prev => prev.map(item => {
                if (!sameFacebookPostId(item.id, postId)) return item;
                const updated = { ...item, commentCount: (item.commentCount ?? 0) + 1, engagements: (item.engagements ?? 0) + 1 };
                const cacheKey = `fbPosts_${fbAccounts.map(a => a.accountIdentifier).join('_')}_${dateRange}_${customDateFrom}_${customDateTo}`;
                const cached = swrGet<FbPagePost[]>(cacheKey);
                if (cached) swrSet(cacheKey, cached.map(cp => sameFacebookPostId(cp.id, postId) ? { ...cp, ...updated } : cp));
                return updated;
            }));
            setDetailPost(prev => prev && sameFacebookPostId(prev.id, postId)
                ? { ...prev, commentCount: (prev.commentCount ?? 0) + 1, engagements: (prev.engagements ?? 0) + 1 }
                : prev);
            toast.success('Đã trả lời comment!');
            setReplyingTo(null);
            setReplyText('');
            window.setTimeout(() => {
                const openPost = selectedPostRef.current;
                if (openPost?.facebookPostId === postId) loadCommentsRef.current(openPost);
            }, 250);
        } catch (err: any) { toast.error(err.response?.data?.message || 'Không thể trả lời.'); }
        finally { setSendingReply(false); }
    };

    const hideComment = async (commentId: string, hide: boolean) => {
        if (!selectedPost) return;
        try {
            await api.post(`/social/facebook/comments/${commentId}/hide`, {
                pageAccountId: selectedPost.pageAccountIdentifier, hide
            });
            toast.success(hide ? 'Đã ẩn comment.' : 'Đã hiện comment.');
            setComments(prev => updateCommentTree(prev, commentId, c => ({ ...c, isHidden: hide })));
        } catch (err: any) { toast.error(err.response?.data?.message || 'Không thể thực hiện.'); }
    };

    const deleteComment = async (commentId: string) => {
        if (!selectedPost || !confirm('Xóa comment này?')) return;
        try {
            await api.delete(`/social/facebook/comments/${commentId}`, {
                params: { pageAccountId: selectedPost.pageAccountIdentifier }
            });
            setComments(prev => removeCommentFromTree(prev, commentId));
            toast.success('Đã xóa comment.');
        } catch (err: any) { toast.error(err.response?.data?.message || 'Không thể xóa comment.'); }
    };

    const hideSensitiveComments = async () => {
        if (!selectedPost) return;
        const targets = flattenComments(comments).filter(c => !c.isHidden && hasSensitiveInfo(c.message));
        if (targets.length === 0) {
            toast.success('Không có comment chứa SĐT/email cần ẩn.');
            return;
        }
        setCommentsLoading(true);
        try {
            const results = await Promise.allSettled(targets.map(c =>
                api.post(`/social/facebook/comments/${c.id}/hide`, {
                    pageAccountId: selectedPost.pageAccountIdentifier,
                    hide: true
                })
            ));
            const hiddenIds = new Set(targets.filter((_, i) => results[i].status === 'fulfilled').map(c => c.id));
            setComments(prev => hiddenIds.size
                ? Array.from(hiddenIds).reduce((items: FbComment[], id) => updateCommentTree(items, id, (c: FbComment) => ({ ...c, isHidden: true })), prev)
                : prev);
            toast.success(`Đã ẩn ${hiddenIds.size}/${targets.length} comment nhạy cảm.`);
        } catch {
            toast.error('Không thể ẩn comment nhạy cảm.');
        } finally {
            setCommentsLoading(false);
        }
    };

    const bulkHideComments = async (hide: boolean) => {
        if (!selectedPost || selectedComments.size === 0) return;
        setBulkCommentLoading(true);
        try {
            const res = await api.post('/social/facebook/comments/bulk-hide', {
                pageAccountId: selectedPost.pageAccountIdentifier,
                commentIds: Array.from(selectedComments),
                hide
            });
            const succeeded = new Set(Object.entries(res.data.results as Record<string, boolean>)
                .filter(([, ok]) => ok).map(([id]) => id));
            setComments(prev => Array.from(succeeded).reduce(
                (items, id) => updateCommentTree(items, id, c => ({ ...c, isHidden: hide })), prev));
            setSelectedComments(new Set());
            toast.success(`${hide ? 'Ẩn' : 'Hiện'} ${res.data.successCount}/${selectedComments.size} comment.`);
        } catch { toast.error('Không thể thực hiện hành động.'); }
        finally { setBulkCommentLoading(false); }
    };

    const bulkDeleteComments = async () => {
        if (!selectedPost || selectedComments.size === 0 || !confirm(`Xóa ${selectedComments.size} comment đã chọn?`)) return;
        setBulkCommentLoading(true);
        try {
            const res = await api.post('/social/facebook/comments/bulk-delete', {
                pageAccountId: selectedPost.pageAccountIdentifier,
                commentIds: Array.from(selectedComments)
            });
            const succeeded = new Set(Object.entries(res.data.results as Record<string, boolean>)
                .filter(([, ok]) => ok).map(([id]) => id));
            setComments(prev => Array.from(succeeded).reduce(
                (items, id) => removeCommentFromTree(items, id), prev));
            setSelectedComments(new Set());
            toast.success(`Đã xóa ${res.data.successCount}/${selectedComments.size} comment.`);
        } catch { toast.error('Không thể xóa comment.'); }
        finally { setBulkCommentLoading(false); }
    };

    const exportPostsCSV = async () => {
        const page = fbAccounts[0];
        if (!page) { toast.error('Chưa có tài khoản Facebook.'); return; }
        const sinceDate = dateRange === 'custom' ? customDateFrom
            : dateRange === '7days' ? new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10)
            : dateRange === '28days' ? new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10)
            : dateRange === '90days' ? new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10)
            : undefined;
        try {
            const url = `/api/social/facebook/${page.accountIdentifier}/posts/export${sinceDate ? `?since=${sinceDate}` : ''}`;
            window.open(`${window.location.origin}${url}`, '_blank');
        } catch { toast.error('Không thể xuất dữ liệu.'); }
    };

    // ── Compose ────────────────────────────────────────────────────────────────
    const inferMediaType = (value: string, fileType?: string): 'image' | 'video' => {
        const lower = value.toLowerCase();
        if (fileType?.startsWith('video/') || /\.(mp4|mov|webm|avi|mkv)(\?|$)/.test(lower)) return 'video';
        return 'image';
    };

    const openComposer = (type: ComposeContentType) => {
        setComposeContentType(type);
        setComposeMenuOpen(false);
        setSelectedPost(null);
        setTab('compose');
    };

    const contentViewLabel: Record<ContentSubView, string> = {
        posts: 'Bài viết và thước phim',
        stories: 'Tin',
        ab_test: 'Thử nghiệm A/B',
        grid: 'Bảng feed và lưới',
        reminders: 'Lượt nhắc và thẻ',
        reels: 'Clip',
        playlists: 'Danh sách phát',
        series: 'Loạt nội dung',
        crosspost: 'Video bạn có thể đăng chéo',
        insights: 'Insights trang',
        pages: 'Quản lý trang',
    };

    const contentTypeByView: Partial<Record<ContentSubView, string>> = {
        stories: 'story',
        ab_test: 'ab_test',
        reminders: 'reminder',
        reels: 'reel',
        playlists: 'playlist',
        series: 'series',
        crosspost: 'crosspost_reel',
    };

    const openAssetModal = (view: ContentSubView, item?: SystemPost) => {
        setEditingAsset(item || null);
        setAssetForm({
            title: item?.title || '',
            content: item?.content || '',
            tags: item?.tags || '',
            linkUrl: item?.linkUrl || '',
            featuredImageUrl: item?.featuredImageUrl || '',
        });
        setContentSubView(view);
        setAssetModalOpen(true);
    };

    const saveAsset = async () => {
        const contentType = contentTypeByView[contentSubView] || 'post';
        if (!assetForm.title.trim() && !assetForm.content.trim()) {
            toast.error('Nhập tiêu đề hoặc nội dung.');
            return;
        }
        setAssetSaving(true);
        try {
            const payload = {
                title: assetForm.title.trim() || contentViewLabel[contentSubView],
                content: assetForm.content.trim(),
                linkUrl: assetForm.linkUrl.trim() || undefined,
                featuredImageUrl: assetForm.featuredImageUrl.trim() || undefined,
                media: assetForm.featuredImageUrl.trim()
                    ? [{ url: assetForm.featuredImageUrl.trim(), mediaType: inferMediaType(assetForm.featuredImageUrl.trim()) }]
                    : [],
                socialAccountIds: [],
                scheduledTimeUtc: null,
                status: 0,
                allowComment: true,
                privacy: 'private',
                contentType,
                tags: assetForm.tags.trim() || undefined,
            };
            if (editingAsset) {
                await api.put(`/social/publishing/posts/${editingAsset.id}`, payload);
                toast.success('Đã cập nhật.');
            } else {
                await api.post('/social/publishing/posts', payload);
                toast.success('Đã tạo mới.');
            }
            setAssetModalOpen(false);
            setEditingAsset(null);
            await loadSystemPosts();
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Không thể lưu dữ liệu.');
        } finally {
            setAssetSaving(false);
        }
    };

    const deleteAsset = async (item: SystemPost) => {
        if (!confirm('Xóa mục này?')) return;
        try {
            await api.delete(`/social/publishing/posts/${item.id}`);
            setSystemPosts(prev => prev.filter(p => p.id !== item.id));
            toast.success('Đã xóa.');
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Không thể xóa.');
        }
    };

    const duplicateAsset = async (item: SystemPost) => {
        try {
            await api.post('/social/publishing/posts', {
                title: `${item.title || contentViewLabel[contentSubView]} - bản sao`,
                content: item.content || '',
                linkUrl: item.linkUrl || undefined,
                featuredImageUrl: item.featuredImageUrl || undefined,
                media: item.featuredImageUrl ? [{ url: item.featuredImageUrl, mediaType: inferMediaType(item.featuredImageUrl) }] : [],
                socialAccountIds: [],
                scheduledTimeUtc: null,
                status: 0,
                allowComment: true,
                privacy: item.privacy || 'private',
                contentType: item.contentType || contentTypeByView[contentSubView] || 'post',
                tags: item.tags || undefined,
            });
            toast.success('Đã nhân bản.');
            loadSystemPosts();
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Không thể nhân bản.');
        }
    };

    // ── Derived (memoized to prevent unnecessary recalculation on every render) ──
    const allAccounts = useMemo(() => [...fbAccounts, ...igAccounts], [fbAccounts, igAccounts]);
    const accountById = useMemo(() => new Map<string, SocialAccount>(allAccounts.map(a => [a.id, a])), [allAccounts]);
    const selectedAccountIdSet = useMemo(() => new Set(selectedInboxAccounts), [selectedInboxAccounts]);
    const selectedFbAccountIdentifiers = useMemo(
        () => fbAccounts
            .filter(account => selectedAccountIdSet.has(account.id))
            .map(account => account.accountIdentifier),
        [fbAccounts, selectedAccountIdSet]
    );

    const allConversations = useMemo(() =>
        [...conversations, ...igConversations]
            .sort((a, b) => new Date(b.updatedTime).getTime() - new Date(a.updatedTime).getTime()),
        [conversations, igConversations]
    );

    const totalUnread = useMemo(() =>
        allConversations.reduce((s, c) => s + c.unreadCount, 0),
        [allConversations]
    );

    const filteredConvs = useMemo(() =>
        allConversations.filter(c => {
            if (inboxSource === 'messenger' && c._platform !== 1) return false;
            if (inboxSource === 'instagram' && c._platform !== 3) return false;
            if (inboxSource === 'pages') return false; // pages tab shows management UI, not convs
            if (selectedInboxAccounts.length > 0 && !selectedInboxAccounts.includes(c._pageId || '')) return false;
            if (convSearch && !c.participantName?.toLowerCase().includes(convSearch.toLowerCase()) && !c.snippet?.toLowerCase().includes(convSearch.toLowerCase())) return false;
            return true;
        }),
        [allConversations, inboxSource, selectedInboxAccounts, convSearch]
    );

    const filteredPosts = useMemo(() =>
        systemPosts.filter(post => {
            if (platformFilter === 'facebook' && !post.targets?.some(t => t.platform === 1)) return false;
            if (platformFilter === 'instagram' && !post.targets?.some(t => t.platform === 3)) return false;
            if (selectedInboxAccounts.length > 0 && !post.targets?.some(t => selectedInboxAccounts.includes(t.socialAccountId))) return false;
            if (postFilter !== 'all') {
                const statuses = (post.targets || []).map(t => {
                    const publishedPostId = t.publishedPostId;
                    return (t.platform === 1 || t.platform === 3) && t.status === 2 && publishedPostId && fbExistsMap[publishedPostId] === false ? 4 : t.status;
                });
                if (postFilter === 'published' && !statuses.includes(2)) return false;
                if (postFilter === 'scheduled' && !statuses.includes(1)) return false;
                if (postFilter === 'pending' && !statuses.includes(0)) return false;
                if (postFilter === 'failed' && !statuses.includes(3)) return false;
                if (postFilter === 'deleted' && !statuses.includes(4)) return false;
            }
            if (postSearch) {
                const q = postSearch.toLowerCase();
                if (!post.content?.toLowerCase().includes(q) && !post.title?.toLowerCase().includes(q)) return false;
            }
            return true;
        }),
        [systemPosts, platformFilter, postFilter, postSearch, fbExistsMap, selectedInboxAccounts]
    );

    // ── No accounts state ──────────────────────────────────────────────────────
    if (allAccounts.length === 0 && fbAccounts.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] gap-4 text-center p-8 bg-white rounded-2xl border border-gray-100">
                <div className="flex gap-3">
                    <div className="w-14 h-14 bg-blue-100 rounded-2xl flex items-center justify-center">
                        <svg viewBox="0 0 24 24" className="w-7 h-7 text-blue-600" fill="currentColor">
                            <path d="M24 12.073c0-6.627-5.373-12-12-12S0 5.446 0 12.073c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                        </svg>
                    </div>
                    <div className="w-14 h-14 bg-pink-100 rounded-2xl flex items-center justify-center">
                        {IG_ICON}
                    </div>
                </div>
                <div>
                    <h3 className="font-semibold text-gray-900">Chưa kết nối tài khoản mạng xã hội</h3>
                    <p className="text-sm text-gray-500 mt-1">
                        Vào <a href="/platforms" className="text-blue-600 hover:underline">Platforms</a> để kết nối Facebook Page hoặc Instagram.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className={`flex flex-col border border-gray-200 bg-white shadow-sm flex-1 ${
            tab === 'inbox' ? 'h-[calc(100dvh-64px)] min-h-[500px] overflow-hidden' : 'min-h-[calc(100dvh-64px)]'
        }`}>
            <div className="shrink-0 border-b border-gray-200 bg-white px-4 py-3">
                <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                        <UnifiedAccountSelector
                            accounts={allAccounts}
                            selectedAccountIds={selectedInboxAccounts}
                            onApply={applyUnifiedAccountSelection}
                            tokenAlerts={tokenAlerts}
                            syncing={convsLoading || igConvsLoading || fbPostsLoading}
                            compact
                        />
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5 text-xs text-gray-400">
                        <span className={`w-2 h-2 rounded-full ${realtimeConnected ? 'bg-green-500 animate-pulse' : 'bg-gray-300'}`} />
                        <span className="hidden sm:inline">{realtimeConnected ? 'Realtime' : 'Offline'}</span>
                    </div>
                </div>
            </div>

            <div className={`flex-1 bg-white ${tab === 'inbox' ? 'min-h-0 overflow-hidden' : ''}`}>

                {/* ── Token expiry banners ── */}
                {tokenAlerts.length > 0 && (
                    <div className="shrink-0 px-4 pt-3 space-y-1.5">
                        {tokenAlerts.map(a => (
                            <div key={a.id} className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                                <span className="shrink-0">⚠️</span>
                                <span className="flex-1">Token tài khoản <strong>{a.accountName}</strong> ({a.platform === 1 ? 'Facebook' : 'Instagram'}) đã hết hạn. Vui lòng ngắt kết nối và kết nối lại.</span>
                                <a href="/platforms" className="shrink-0 px-2.5 py-1 bg-amber-600 text-white rounded-md font-medium hover:bg-amber-700">Kết nối lại</a>
                            </div>
                        ))}
                    </div>
                )}

                {/* ── Global Page Switcher ── */}
                {false && (fbAccounts.length > 0 || igAccounts.length > 0) && (
                    <div className="shrink-0 flex items-center gap-1.5 px-3 py-2 border-b border-gray-100 bg-gray-50 overflow-x-auto">
                        {/* "Tất cả trang" button */}
                        <button
                            onClick={() => setActivePage(null)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-all shrink-0 ${
                                !activePage
                                    ? 'bg-[#1c3a6e] text-white border-[#1c3a6e] shadow-sm'
                                    : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-white'
                            }`}
                        >
                            <Globe className="w-3.5 h-3.5" />
                            Tất cả trang
                        </button>

                        {/* Divider */}
                        {(fbAccounts.length + igAccounts.length) > 0 && (
                            <span className="w-px h-5 bg-gray-200 shrink-0" />
                        )}

                        {/* Facebook pages */}
                        {fbAccounts.map(account => {
                            const isActive = activePage?.id === account.id;
                            const needsReconnect = tokenAlerts.some(t => t.id === account.id);
                            return (
                                <button
                                    key={account.id}
                                    onClick={() => setActivePage(isActive ? null : account)}
                                    title={account.accountName + (needsReconnect ? ' — Token hết hạn' : '')}
                                    className={`flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-all shrink-0 ${
                                        isActive
                                            ? 'bg-[#1877F2] text-white border-[#1877F2] shadow-sm'
                                            : needsReconnect
                                                ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                                : 'bg-white text-gray-700 border-gray-200 hover:border-blue-300 hover:bg-blue-50'
                                    }`}
                                >
                                    <div className="relative">
                                        {account.avatarUrl ? (
                                            <img src={account.avatarUrl} alt="" className="w-5 h-5 rounded-full object-cover" />
                                        ) : (
                                            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold ${isActive ? 'bg-white/30 text-white' : 'bg-[#1877F2] text-white'}`}>
                                                {account.accountName?.charAt(0)?.toUpperCase() || 'F'}
                                            </div>
                                        )}
                                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-white rounded-full flex items-center justify-center">
                                            <svg viewBox="0 0 24 24" className="w-2 h-2" fill="#1877F2"><path d="M24 12.073c0-6.627-5.373-12-12-12S0 5.446 0 12.073c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                                        </span>
                                    </div>
                                    <span className="max-w-[120px] truncate">{account.accountName}</span>
                                    {needsReconnect && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />}
                                </button>
                            );
                        })}

                        {/* Instagram accounts */}
                        {igAccounts.map(account => {
                            const isActive = activePage?.id === account.id;
                            const needsReconnect = tokenAlerts.some(t => t.id === account.id);
                            return (
                                <button
                                    key={account.id}
                                    onClick={() => setActivePage(isActive ? null : account)}
                                    title={account.accountName + (needsReconnect ? ' — Token hết hạn' : '')}
                                    className={`flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-all shrink-0 ${
                                        isActive
                                            ? 'bg-gradient-to-r from-[#dc2743] to-[#bc1888] text-white border-transparent shadow-sm'
                                            : needsReconnect
                                                ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                                : 'bg-white text-gray-700 border-gray-200 hover:border-pink-300 hover:bg-pink-50'
                                    }`}
                                >
                                    <div className="relative">
                                        {account.avatarUrl ? (
                                            <img src={account.avatarUrl} alt="" className="w-5 h-5 rounded-full object-cover" />
                                        ) : (
                                            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold ${isActive ? 'bg-white/30 text-white' : 'bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] text-white'}`}>
                                                {account.accountName?.charAt(0)?.toUpperCase() || 'I'}
                                            </div>
                                        )}
                                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-white rounded-full flex items-center justify-center overflow-hidden">
                                            <svg viewBox="0 0 24 24" className="w-2 h-2"><defs><linearGradient id="igs" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stopColor="#f09433"/><stop offset="50%" stopColor="#dc2743"/><stop offset="100%" stopColor="#bc1888"/></linearGradient></defs><path fill="url(#igs)" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>
                                        </span>
                                    </div>
                                    <span className="max-w-[120px] truncate">{account.accountName}</span>
                                    {needsReconnect && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />}
                                </button>
                            );
                        })}

                        {/* Active page label */}
                        {activePage && (
                            <span className="ml-auto shrink-0 text-[11px] text-gray-400 pr-1 italic">
                                Đang xem: <strong className="text-gray-600 not-italic">{activePage?.accountName}</strong>
                            </span>
                        )}
                    </div>
                )}

                {tab === 'inbox' && (
                    <FacebookInboxTab
                        fbAccounts={fbAccounts}
                        igAccounts={igAccounts}
                        allAccounts={allAccounts}
                        accountById={accountById}
                        tokenAlerts={tokenAlerts}
                        conversations={conversations}
                        igConversations={igConversations}
                        allConversations={allConversations}
                        filteredConvs={filteredConvs}
                        convsLoading={convsLoading}
                        igConvsLoading={igConvsLoading}
                        igInboxError={igInboxError}
                        totalUnread={totalUnread}
                        selectedConv={selectedConv}
                        setSelectedConv={setSelectedConv}
                        messages={messages}
                        msgsLoading={msgsLoading}
                        msgText={msgText}
                        setMsgText={setMsgText}
                        sendingMsg={sendingMsg}
                        messagesEndRef={messagesEndRef}
                        conversationActionLoading={conversationActionLoading}
                        convSearch={convSearch}
                        setConvSearch={setConvSearch}
                        inboxFilter={inboxFilter}
                        setInboxFilter={setInboxFilter}
                        inboxSource={inboxSource}
                        setInboxSource={setInboxSource}
                        selectedInboxAccount={selectedInboxAccounts.length === 1 ? selectedInboxAccounts[0] : null}
                        setSelectedInboxAccount={setSelectedInboxAccount}
                        selectedInboxAccounts={selectedInboxAccounts}
                        setSelectedInboxAccounts={setSelectedInboxAccounts}
                        fbPagePosts={fbPagePosts}
                        fbPostsLoading={fbPostsLoading}
                        selectedPost={selectedPost}
                        setSelectedPost={setSelectedPost}
                        comments={comments}
                        setComments={setComments}
                        commentsLoading={commentsLoading}
                        replyingTo={replyingTo}
                        setReplyingTo={setReplyingTo}
                        replyText={replyText}
                        setReplyText={setReplyText}
                        sendingReply={sendingReply}
                        loadInbox={loadInbox}
                        loadIgInbox={loadIgInbox}
                        loadMessages={loadMessages}
                        sendMessage={sendMessage}
                        markSelectedConversationRead={markSelectedConversationRead}
                        deleteSelectedConversation={deleteSelectedConversation}
                        loadFbPagePosts={loadFbPagePosts}
                        loadComments={loadComments}
                        hideComment={hideComment}
                        deleteComment={deleteComment}
                        replyComment={replyComment}
                        hideSensitiveComments={hideSensitiveComments}
                        loadingGuardRef={loadingGuard}
                    />
                )}

                {/* ── Posts Tab ── */}
                {tab === 'posts' && (
                    <FacebookContentTab
                        fbAccounts={fbAccounts}
                        igAccounts={igAccounts}
                        allAccounts={allAccounts}
                        tokenAlerts={tokenAlerts}
                        activePage={activePage}
                        selectedInboxAccounts={selectedInboxAccounts}
                        selectedFbAccountIdentifiers={selectedFbAccountIdentifiers}
                        allConversations={allConversations}
                        postFilter={postFilter}
                        platformFilter={platformFilter}
                        postSearch={postSearch}
                        postSort={postSort}
                        postAccountFilter={postAccountFilter}
                        postTypeFilter={postTypeFilter}
                        filterMenuOpen={filterMenuOpen}
                        exportMenuOpen={exportMenuOpen}
                        dateMenuOpen={dateMenuOpen}
                        accountMenuOpen={accountMenuOpen}
                        fbPagePosts={fbPagePosts}
                        fbPostsLoading={fbPostsLoading}
                        fbPostNextCursors={fbPostNextCursors}
                        loadingMorePosts={loadingMorePosts}
                        systemPosts={systemPosts}
                        postsLoading={postsLoading}
                        filteredPosts={filteredPosts}
                        fbExistsMap={fbExistsMap}
                        verifying={verifying}
                        deletingPostId={deletingPostId}
                        selectedRows={selectedRows}
                        columnModalOpen={columnModalOpen}
                        columnSearch={columnSearch}
                        visiblePostColumns={visiblePostColumns}
                        draftPostColumns={draftPostColumns}
                        contentSubView={contentSubView}
                        contentSidebarCollapsed={contentSidebarCollapsed}
                        contentViewLabel={contentViewLabel}
                        dateRange={dateRange}
                        customDateFrom={customDateFrom}
                        customDateTo={customDateTo}
                        comments={comments}
                        commentsLoading={commentsLoading}
                        replyingTo={replyingTo}
                        replyText={replyText}
                        sendingReply={sendingReply}
                        selectedPost={selectedPost}
                        selectedComments={selectedComments}
                        bulkCommentLoading={bulkCommentLoading}
                        commentFilter={commentFilter}
                        detailPost={detailPost}
                        detailPage={detailPage}
                        detailLoading={detailLoading}
                        detailNewComment={detailNewComment}
                        detailCommenting={detailCommenting}
                        detailLiking={detailLiking}
                        detailFromCache={detailFromCache}
                        detailCacheError={detailCacheError}
                        insightHistory={insightHistory}
                        insightHistoryLoading={insightHistoryLoading}
                        pageInsights={pageInsights}
                        pageInsightsLoading={pageInsightsLoading}
                        igMedia={igMedia}
                        igMediaLoading={igMediaLoading}
                        assetModalOpen={assetModalOpen}
                        assetSaving={assetSaving}
                        editingAsset={editingAsset}
                        assetForm={assetForm}
                        composeContentType={composeContentType}
                        composeMenuOpen={composeMenuOpen}
                        setPostFilter={setPostFilter}
                        setPostSearch={setPostSearch}
                        setPostSort={setPostSort}
                        setPostAccountFilter={setPostAccountFilter}
                        setPostTypeFilter={setPostTypeFilter}
                        setFilterMenuOpen={setFilterMenuOpen}
                        setExportMenuOpen={setExportMenuOpen}
                        setDateMenuOpen={setDateMenuOpen}
                        setAccountMenuOpen={setAccountMenuOpen}
                        setColumnModalOpen={setColumnModalOpen}
                        setColumnSearch={setColumnSearch}
                        setVisiblePostColumns={setVisiblePostColumns}
                        setDraftPostColumns={setDraftPostColumns}
                        setSelectedRows={setSelectedRows}
                        setContentSubView={setContentSubView}
                        setContentSidebarCollapsed={setContentSidebarCollapsed}
                        setDateRange={setDateRange}
                        setCustomDateFrom={setCustomDateFrom}
                        setCustomDateTo={setCustomDateTo}
                        setSelectedComments={setSelectedComments}
                        setBulkCommentLoading={setBulkCommentLoading}
                        setCommentFilter={setCommentFilter}
                        setReplyingTo={setReplyingTo}
                        setReplyText={setReplyText}
                        setSelectedPost={setSelectedPost}
                        setDetailNewComment={setDetailNewComment}
                        setComposeMenuOpen={setComposeMenuOpen}
                        setAssetForm={setAssetForm}
                        setTab={setTab}
                        setInboxSource={setInboxSource}
                        setSelectedInboxAccount={setSelectedInboxAccount}
                        applyUnifiedAccountSelection={applyUnifiedAccountSelection}
                        loadFbPagePosts={loadFbPagePosts}
                        loadSystemPosts={loadSystemPosts}
                        loadMoreFbPosts={loadMoreFbPosts}
                        loadComments={loadComments}
                        loadIgMedia={loadIgMedia}
                        loadPageInsights={loadPageInsights}
                        openAssetModal={openAssetModal}
                        openComposer={openComposer}
                        deleteAsset={deleteAsset}
                        duplicateAsset={duplicateAsset}
                        deleteFromSocialTarget={deleteFromSocialTarget}
                        deletePublishedFromFacebook={deletePublishedFromFacebook}
                        hideComment={hideComment}
                        deleteComment={deleteComment}
                        replyComment={replyComment}
                        hideSensitiveComments={hideSensitiveComments}
                        bulkHideComments={bulkHideComments}
                        bulkDeleteComments={bulkDeleteComments}
                        commentOnDetailPost={commentOnDetailPost}
                        openPostDetail={openPostDetail}
                        closePostDetail={closePostDetail}
                        getFallbackImageForFbPost={getFallbackImageForFbPost}
                        saveAsset={saveAsset}
                        likeDetailPost={likeDetailPost}
                        exportPostsCSV={exportPostsCSV}
                        loadingGuardRef={loadingGuard}
                    />
                )}

                {/* ── Compose Tab ── */}
                {tab === 'compose' && (
                    <FacebookComposeTab
                        composeContentType={composeContentType}
                        allAccounts={allAccounts}
                        accountById={accountById}
                        onGoBack={() => setTab('posts')}
                    />
                )}
            </div>
                {assetModalOpen && (
                    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setAssetModalOpen(false)}>
                        <div className="w-full max-w-2xl bg-white rounded-xl shadow-xl border border-gray-200" onClick={e => e.stopPropagation()}>
                            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                                <div>
                                    <h3 className="text-lg font-bold text-gray-900">
                                        {editingAsset ? 'Chỉnh sửa' : 'Tạo'} {contentViewLabel[contentSubView]?.toLowerCase()}
                                    </h3>
                                    <p className="text-xs text-gray-500">Dữ liệu được lưu qua API social publishing và hiển thị lại trong mục tương ứng.</p>
                                </div>
                                <button onClick={() => setAssetModalOpen(false)} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">✕</button>
                            </div>
                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Tiêu đề</label>
                                    <input value={assetForm.title} onChange={e => setAssetForm(prev => ({ ...prev, title: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-blue-400"
                                        placeholder={`Tên ${contentViewLabel[contentSubView]?.toLowerCase()}`} />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Nội dung / mô tả</label>
                                    <textarea value={assetForm.content} onChange={e => setAssetForm(prev => ({ ...prev, content: e.target.value }))}
                                        rows={5}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-blue-400 resize-none"
                                        placeholder={contentSubView === 'ab_test' ? 'Ví dụ: A: nội dung 1\nB: nội dung 2\nTiêu chí thắng: tương tác cao hơn' : 'Nhập mô tả, ghi chú vận hành hoặc nội dung mẫu'} />
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Thẻ / hashtag</label>
                                        <input value={assetForm.tags} onChange={e => setAssetForm(prev => ({ ...prev, tags: e.target.value }))}
                                            className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-blue-400"
                                            placeholder="#sale #launch hoặc nhóm nội dung" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Link liên quan</label>
                                        <input value={assetForm.linkUrl} onChange={e => setAssetForm(prev => ({ ...prev, linkUrl: e.target.value }))}
                                            className="w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-blue-400"
                                            placeholder="https://..." />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Ảnh/video đại diện</label>
                                    <div className="flex gap-2">
                                        <input value={assetForm.featuredImageUrl} onChange={e => setAssetForm(prev => ({ ...prev, featuredImageUrl: e.target.value }))}
                                            className="flex-1 border border-gray-200 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-blue-400"
                                            placeholder="/uploads/... hoặc URL public" />
                                        <label className="px-3 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50 cursor-pointer">
                                            Tải lên
                                            <input type="file" accept="image/*,video/*" className="hidden" onChange={async e => {
                                                const file = e.target.files?.[0];
                                                if (!file) return;
                                                const formData = new FormData();
                                                formData.append('file', file);
                                                try {
                                                    const res = await api.post('/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
                                                    if (res.data?.url) setAssetForm(prev => ({ ...prev, featuredImageUrl: resolveMediaUrl(res.data.url) }));
                                                    toast.success('Đã tải file lên.');
                                                } catch {
                                                    toast.error('Không thể tải file.');
                                                }
                                            }} />
                                        </label>
                                    </div>
                                    {assetForm.featuredImageUrl && (
                                        <div className="mt-3">
                                            {inferMediaType(assetForm.featuredImageUrl) === 'video'
                                                ? <video src={resolveMediaUrl(assetForm.featuredImageUrl)} className="h-36 rounded-lg border border-gray-200" controls />
                                                : <img src={resolveMediaUrl(assetForm.featuredImageUrl)} className="h-36 rounded-lg border border-gray-200 object-cover" alt="" />}
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="px-5 py-4 border-t border-gray-100 flex items-center justify-end gap-3">
                                <button onClick={() => setAssetModalOpen(false)} className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Hủy</button>
                                <button onClick={saveAsset} disabled={assetSaving}
                                    className="px-5 py-2 text-sm bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 flex items-center gap-2">
                                    {assetSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                                    Lưu
                                </button>
                            </div>
                        </div>
                    </div>
                )}
        </div>
    );
}
