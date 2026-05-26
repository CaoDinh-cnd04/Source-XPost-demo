import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../../lib/axios';
import toast from 'react-hot-toast';
import { MessageCircle, Heart, ExternalLink, RefreshCw, Send, Image, EyeOff, Trash2 } from 'lucide-react';
import type { SocialAccount, IgMedia, IgComment } from './facebook/types';
import { timeAgo } from './facebook/utils';

type Tab = 'posts' | 'comments';

export default function InstagramManager() {
    const [accounts, setAccounts] = useState<SocialAccount[]>([]);
    const [selected, setSelected] = useState<SocialAccount | null>(null);
    const [tab, setTab] = useState<Tab>('posts');

    const [posts, setPosts] = useState<IgMedia[]>([]);
    const [postsLoading, setPostsLoading] = useState(false);

    const [selectedPost, setSelectedPost] = useState<IgMedia | null>(null);
    const [comments, setComments] = useState<IgComment[]>([]);
    const [commentsLoading, setCommentsLoading] = useState(false);
    const [replyText, setReplyText] = useState('');
    const [replyingTo, setReplyingTo] = useState<string | null>(null);
    const [sendingReply, setSendingReply] = useState(false);

    useEffect(() => {
        api.get('/socialaccounts').then(res => {
            const igAccounts = (res.data as SocialAccount[]).filter(a => a.platform === 3);
            setAccounts(igAccounts);
            if (igAccounts.length > 0) setSelected(igAccounts[0]);
        }).catch(() => toast.error('Không thể tải tài khoản Instagram.'));
    }, []);

    const loadPosts = useCallback(async () => {
        if (!selected) return;
        setPostsLoading(true);
        try {
            const res = await api.get(`/social/instagram/${selected.accountIdentifier}/media`);
            setPosts(res.data || []);
        } catch (err: any) {
            const detail = err.response?.data?.detail || err.response?.data?.message || 'Không thể tải bài viết Instagram.';
            toast.error(detail);
            setPosts([]);
        } finally {
            setPostsLoading(false);
        }
    }, [selected]);

    useEffect(() => {
        if (selected && tab === 'posts') loadPosts();
    }, [selected, tab, loadPosts]);

    const loadComments = useCallback(async (post: IgMedia) => {
        setSelectedPost(post);
        setCommentsLoading(true);
        setComments([]);
        try {
            const res = await api.get(`/social/instagram/media/${post.id}/comments`, {
                params: { igAccountId: selected?.accountIdentifier }
            });
            const loadedComments = res.data || [];
            setComments(loadedComments);
            const loadedCount = loadedComments.reduce((sum: number, c: IgComment) => sum + 1 + (c.replies?.length || 0), 0);
            setPosts(prev => prev.map(item => item.id === post.id
                ? { ...item, commentsCount: Math.max(item.commentsCount || 0, loadedCount) }
                : item));
            setSelectedPost(prev => prev && prev.id === post.id
                ? { ...prev, commentsCount: Math.max(prev.commentsCount || 0, loadedCount) }
                : prev);
        } catch {
            toast.error('Không thể tải bình luận.');
        } finally {
            setCommentsLoading(false);
        }
    }, [selected]);

    const handleReply = async (commentId: string) => {
        if (!replyText.trim() || !selected) return;
        setSendingReply(true);
        try {
            await api.post(`/social/instagram/comments/${commentId}/reply`, {
                igAccountId: selected.accountIdentifier,
                message: replyText.trim(),
            });
            toast.success('Đã trả lời!');
            setReplyText('');
            setReplyingTo(null);
            if (selectedPost) loadComments(selectedPost);
        } catch {
            toast.error('Không thể gửi trả lời.');
        } finally {
            setSendingReply(false);
        }
    };

    const hideComment = async (commentId: string) => {
        if (!selected) return;
        try {
            await api.post(`/social/instagram/comments/${commentId}/hide`, {
                accountId: selected.id,
                hide: true,
            });
            toast.success('Đã ẩn bình luận.');
            if (selectedPost) loadComments(selectedPost);
        } catch {
            toast.error('Không thể ẩn bình luận.');
        }
    };

    const deleteComment = async (commentId: string) => {
        if (!selected || !confirm('Xóa bình luận này?')) return;
        try {
            await api.delete(`/social/instagram/comments/${commentId}`, {
                params: { accountId: selected.id }
            });
            setComments(prev => prev.filter(c => c.id !== commentId));
            toast.success('Đã xóa bình luận.');
        } catch {
            toast.error('Không thể xóa bình luận.');
        }
    };

    const normalizeUsername = (value?: string | null) => (value || '').replace(/^@/, '').toLowerCase();
    const getCommentAvatar = (comment: IgComment) => {
        if (comment.profilePictureUrl) return comment.profilePictureUrl;
        if (selected && normalizeUsername(comment.username) === normalizeUsername(selected.accountName)) return selected.avatarUrl;
        return null;
    };
    const apiInstagramAuthor = (comment: IgComment) =>
        comment.username?.trim() ? `@${comment.username.replace(/^@/, '')}` : 'Instagram API không trả username';
    const renderCommentAvatar = (comment: IgComment, sizeClass: string, textClass: string) => {
        const avatar = getCommentAvatar(comment);
        return (
            <div className={`${sizeClass} rounded-full bg-gradient-to-br from-pink-400 to-purple-500 flex items-center justify-center text-white font-bold shrink-0 overflow-hidden`}>
                {avatar ? (
                    <img src={avatar} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                    <span className={textClass}>{comment.username?.charAt(0).toUpperCase() || '?'}</span>
                )}
            </div>
        );
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center"
                        style={{ background: 'linear-gradient(135deg, #f09433, #e6683c, #dc2743, #cc2366, #bc1888)' }}>
                        <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                        </svg>
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-gray-900">Instagram Manager</h2>
                        <p className="text-sm text-gray-500">Quản lý nội dung & bình luận Instagram</p>
                    </div>
                </div>
                {selected && (
                    <button onClick={loadPosts} className="flex items-center gap-2 px-3 py-2 text-sm text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors">
                        <RefreshCw className="w-4 h-4" /> Làm mới
                    </button>
                )}
            </div>

            {accounts.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
                    <div className="w-16 h-16 rounded-2xl mx-auto mb-4 flex items-center justify-center"
                        style={{ background: 'linear-gradient(135deg, #f09433, #e6683c, #dc2743, #cc2366, #bc1888)' }}>
                        <Image className="w-8 h-8 text-white" />
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">Chưa kết nối Instagram</h3>
                    <p className="text-gray-500 text-sm mb-4">Kết nối tài khoản Facebook có liên kết Instagram Business để bắt đầu.</p>
                    <Link to="/platforms" className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-sm rounded-xl hover:bg-black transition-colors">
                        Kết nối Facebook
                    </Link>
                </div>
            ) : (
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    {/* Account selector + Tabs */}
                    <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 flex-wrap gap-3">
                        <select value={selected?.id || ''} onChange={e => setSelected(accounts.find(a => a.id === e.target.value) || null)}
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-gray-400">
                            {accounts.map(a => <option key={a.id} value={a.id}>{a.accountName}</option>)}
                        </select>
                        <div className="flex bg-gray-100 rounded-lg p-1">
                            {(['posts', 'comments'] as Tab[]).map(t => (
                                <button key={t} onClick={() => setTab(t)}
                                    className={`px-4 py-1.5 text-sm rounded-md font-medium transition-all ${tab === t ? 'bg-white shadow text-gray-900' : 'text-gray-500'}`}>
                                    {t === 'posts' ? 'Bài viết' : 'Bình luận'}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Posts tab */}
                    {tab === 'posts' && (
                        <div className="p-5">
                            {postsLoading ? (
                                <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-4 border-pink-500 border-t-transparent" /></div>
                            ) : posts.length === 0 ? (
                                <div className="text-center py-16 text-gray-400">
                                    <Image className="w-10 h-10 mx-auto mb-3 opacity-30" />
                                    <p>Chưa có bài viết nào.</p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                    {posts.map(post => (
                                        <div key={post.id}
                                            onClick={() => { setTab('comments'); loadComments(post); }}
                                            className="group relative aspect-square rounded-xl overflow-hidden bg-gray-100 cursor-pointer">
                                            {post.mediaUrl ? (
                                                <img src={post.thumbnailUrl || post.mediaUrl} alt={post.caption || ''} className="w-full h-full object-cover" />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center">
                                                    <Image className="w-8 h-8 text-gray-300" />
                                                </div>
                                            )}
                                            {post.mediaType === 'VIDEO' && (
                                                <div className="absolute top-2 right-2 bg-black/60 text-white text-[10px] px-1.5 py-0.5 rounded">VIDEO</div>
                                            )}
                                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 text-white text-sm">
                                                <div className="flex items-center gap-3">
                                                    <span className="flex items-center gap-1"><Heart className="w-4 h-4" /> {post.likeCount}</span>
                                                    <span className="flex items-center gap-1"><MessageCircle className="w-4 h-4" /> {post.commentsCount}</span>
                                                </div>
                                                <span className="text-xs opacity-80">Xem bình luận</span>
                                            </div>
                                            <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/60 to-transparent">
                                                <p className="text-white text-[10px] line-clamp-1">{post.caption || '(Không có caption)'}</p>
                                                <div className="flex items-center gap-2 mt-1 text-white/70 text-[10px]">
                                                    <span className="flex items-center gap-0.5"><Heart className="w-3 h-3" /> {post.likeCount}</span>
                                                    <span className="flex items-center gap-0.5"><MessageCircle className="w-3 h-3" /> {post.commentsCount}</span>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Comments tab */}
                    {tab === 'comments' && (
                        <div className="flex h-[600px]">
                            {/* Post list sidebar */}
                            <div className="w-48 shrink-0 border-r border-gray-100 overflow-y-auto">
                                {posts.map(post => (
                                    <div key={post.id} onClick={() => loadComments(post)}
                                        className={`flex items-center gap-2 p-3 cursor-pointer border-b border-gray-50 hover:bg-gray-50 transition-colors ${selectedPost?.id === post.id ? 'bg-pink-50 border-l-2 border-l-pink-400' : ''}`}>
                                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100 shrink-0">
                                            {post.mediaUrl ? <img src={post.thumbnailUrl || post.mediaUrl} alt="" className="w-full h-full object-cover" /> : <Image className="w-5 h-5 text-gray-300 m-auto mt-2.5" />}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs text-gray-700 truncate">{post.caption || '—'}</p>
                                            <p className="text-[10px] text-gray-400">{post.commentsCount} bình luận</p>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Comments panel */}
                            <div className="flex-1 flex flex-col overflow-hidden">
                                {!selectedPost ? (
                                    <div className="flex-1 flex items-center justify-center text-gray-400">
                                        <div className="text-center">
                                            <MessageCircle className="w-10 h-10 mx-auto mb-2 opacity-30" />
                                            <p className="text-sm">Chọn một bài viết để xem bình luận</p>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <div className="p-4 border-b border-gray-100 flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100 shrink-0">
                                                {selectedPost.mediaUrl && <img src={selectedPost.thumbnailUrl || selectedPost.mediaUrl} alt="" className="w-full h-full object-cover" />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm text-gray-800 truncate">{selectedPost.caption || '(Không có caption)'}</p>
                                                <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-400">
                                                    <span className="flex items-center gap-1"><Heart className="w-3 h-3" /> {selectedPost.likeCount}</span>
                                                    <span className="flex items-center gap-1"><MessageCircle className="w-3 h-3" /> {selectedPost.commentsCount}</span>
                                                    <span>{timeAgo(selectedPost.timestamp)}</span>
                                                </div>
                                            </div>
                                            {selectedPost.permalink && (
                                                <a href={selectedPost.permalink} target="_blank" rel="noreferrer"
                                                    className="p-1.5 text-gray-400 hover:text-gray-600">
                                                    <ExternalLink className="w-4 h-4" />
                                                </a>
                                            )}
                                        </div>
                                        <div className="flex-1 overflow-y-auto p-4 space-y-3">
                                            {commentsLoading ? (
                                                <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-3 border-pink-500 border-t-transparent" /></div>
                                            ) : comments.length === 0 ? (
                                                <div className="text-center py-8 text-gray-400">
                                                    <MessageCircle className="w-8 h-8 mx-auto mb-2 opacity-30" />
                                                    <p className="text-sm">Chưa có bình luận nào.</p>
                                                </div>
                                            ) : comments.map(c => (
                                                <div key={c.id} className="space-y-2">
                                                    <div className="flex gap-3">
                                                        {renderCommentAvatar(c, 'w-8 h-8', 'text-xs')}
                                                        <div className="flex-1">
                                                            <div className="bg-gray-50 rounded-2xl px-3 py-2">
                                                                <p className="text-xs font-semibold text-gray-900">{apiInstagramAuthor(c)}</p>
                                                                <p className="text-sm text-gray-700 mt-0.5">{c.text}</p>
                                                                <button onClick={() => hideComment(c.id)}
                                                                    className="inline-flex items-center gap-1 text-[10px] text-gray-500 hover:text-gray-800 font-medium">
                                                                    <EyeOff className="w-3 h-3" /> Ẩn
                                                                </button>
                                                                <button onClick={() => deleteComment(c.id)}
                                                                    className="inline-flex items-center gap-1 text-[10px] text-red-500 hover:text-red-700 font-medium">
                                                                    <Trash2 className="w-3 h-3" /> Xóa
                                                                </button>
                                                            </div>
                                                            <div className="flex items-center gap-3 mt-1 ml-2">
                                                                <span className="text-[10px] text-gray-400">{timeAgo(c.timestamp)}</span>
                                                                {(c.likeCount ?? 0) > 0 && (
                                                                    <span className="flex items-center gap-0.5 text-[10px] text-gray-400">
                                                                        <Heart className="w-2.5 h-2.5" />{c.likeCount}
                                                                    </span>
                                                                )}
                                                                <button onClick={() => setReplyingTo(replyingTo === c.id ? null : c.id)}
                                                                    className="text-[10px] text-pink-500 hover:text-pink-700 font-medium">Trả lời</button>
                                                            </div>
                                                            {replyingTo === c.id && (
                                                                <div className="flex gap-2 mt-2">
                                                                    <input value={replyText} onChange={e => setReplyText(e.target.value)}
                                                                        placeholder="Nhập trả lời..."
                                                                        className="flex-1 text-sm border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-pink-400"
                                                                        onKeyDown={e => e.key === 'Enter' && !sendingReply && handleReply(c.id)} />
                                                                    <button onClick={() => handleReply(c.id)} disabled={sendingReply || !replyText.trim()}
                                                                        className="p-2 bg-pink-500 text-white rounded-xl hover:bg-pink-600 disabled:opacity-50 transition-colors">
                                                                        <Send className="w-4 h-4" />
                                                                    </button>
                                                                </div>
                                                            )}
                                                            {c.replies && c.replies.length > 0 && (
                                                                <div className="ml-4 mt-2 space-y-2">
                                                                    {c.replies.map(r => (
                                                                        <div key={r.id} className="flex gap-2">
                                                                            {renderCommentAvatar(r, 'w-6 h-6', 'text-[10px]')}
                                                                            <div className="bg-gray-50 rounded-xl px-3 py-2">
                                                                                <p className="text-[10px] font-semibold text-gray-900">{apiInstagramAuthor(r)}</p>
                                                                                <p className="text-xs text-gray-700">{r.text}</p>
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
