import { useState, useEffect, useRef } from 'react';
import api from '../../../lib/axios';
import toast from 'react-hot-toast';
import {
    ChevronLeft, Image, Video, Link, LockKeyhole, Clock,
    CheckCircle2, Send, Loader2, FileText, Tv, Eye,
    MessageCircle, ThumbsUp, Share2, Heart, Bookmark,
} from 'lucide-react';
import { resolveMediaUrl } from './utils';
import { FB_ICON, IG_ICON } from './constants';
import type { ComposeContentType, ComposeMediaItem, SocialAccount } from './types';

// ── Props ─────────────────────────────────────────────────────────────────────
interface FacebookComposeTabProps {
    composeContentType: ComposeContentType;
    allAccounts: SocialAccount[];
    accountById: Map<string, SocialAccount>;
    onGoBack: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────
export function FacebookComposeTab({
    composeContentType,
    allAccounts,
    accountById,
    onGoBack,
}: FacebookComposeTabProps) {

    // ── Internal state ────────────────────────────────────────────────────────
    const [composeAccounts, setComposeAccounts] = useState<string[]>([]);
    const [composeText, setComposeText] = useState('');
    const [composeImageUrl, setComposeImageUrl] = useState('');
    const [composeImagePreview, setComposeImagePreview] = useState('');
    const [composeMediaType, setComposeMediaType] = useState<'image' | 'video'>('image');
    const [composeMediaItems, setComposeMediaItems] = useState<ComposeMediaItem[]>([]);
    const [composeLink, setComposeLink] = useState('');
    const [composeTags, setComposeTags] = useState('');
    const [composeSchedule, setComposeSchedule] = useState('');
    const [composeMode, setComposeMode] = useState<'now' | 'schedule'>('now');
    const [composePrivacy, setComposePrivacy] = useState<'public' | 'unpublished' | 'private'>('public');
    const [publishing, setPublishing] = useState(false);
    const composeFileRef = useRef<HTMLInputElement>(null);

    // ── composeMeta ───────────────────────────────────────────────────────────
    const composeMeta = {
        post:           { title: 'Tạo bài viết',                      mediaTitle: 'File phương tiện',       textLabel: 'Văn bản',            preview: 'Bảng feed Facebook',       action: 'Đăng' },
        story:          { title: 'Tạo tin',                            mediaTitle: 'File phương tiện',       textLabel: 'Chữ trên tin',       preview: 'Tin trên Facebook',         action: 'Chia sẻ' },
        reel:           { title: 'Tạo thước phim',                     mediaTitle: 'File phương tiện',       textLabel: 'Mô tả',              preview: 'Thước phim Facebook',       action: 'Tiếp' },
        bulk_reel:      { title: 'Tải hàng loạt thước phim lên',       mediaTitle: 'Danh sách video',        textLabel: 'Mô tả mặc định',     preview: 'Hàng loạt thước phim',     action: 'Đăng' },
        crosspost_reel: { title: 'Đăng thước phim trên các trang',     mediaTitle: 'Video thước phim',       textLabel: 'Mô tả',              preview: 'Đăng chéo thước phim',     action: 'Đăng' },
        live:           { title: 'Phát trực tiếp',                     mediaTitle: 'Thiết lập phát trực tiếp', textLabel: 'Mô tả livestream', preview: 'Live Preview',              action: 'Lưu lịch live' },
    } satisfies Record<ComposeContentType, { title: string; mediaTitle: string; textLabel: string; preview: string; action: string }>;

    // ── Media helpers ─────────────────────────────────────────────────────────
    const inferMediaType = (value: string, fileType?: string): 'image' | 'video' => {
        const lower = value.toLowerCase();
        if (fileType?.startsWith('video/') || /\.(mp4|mov|webm|avi|mkv)(\?|$)/.test(lower)) return 'video';
        return 'image';
    };

    const setComposeMedia = (url: string, mediaType?: 'image' | 'video') => {
        const fullUrl = resolveMediaUrl(url);
        const type = mediaType ?? inferMediaType(fullUrl);
        setComposeImageUrl(fullUrl);
        setComposeImagePreview(fullUrl);
        setComposeMediaType(type);
        setComposeMediaItems(fullUrl ? [{ url: fullUrl, mediaType: type }] : []);
    };

    const handleMediaUpload = async (file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        try {
            const res = await api.post('/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
            const url = Array.isArray(res.data) ? res.data[0]?.url : res.data?.url;
            if (url) {
                const full = resolveMediaUrl(url);
                const type = (res.data?.mediaType as 'image' | 'video' | undefined) ?? inferMediaType(full, file.type);
                setComposeMedia(full, type);
                toast.success('Đã tải file lên!');
            }
        } catch { toast.error('Tải file thất bại.'); }
    };

    const handleMultipleMediaUpload = async (files: FileList | File[]) => {
        const fileArr = Array.from(files);
        const results = await Promise.allSettled(
            fileArr.map(file => {
                const formData = new FormData();
                formData.append('file', file);
                return api.post('/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } })
                    .then(res => {
                        const url = res.data?.url;
                        if (!url) throw new Error('no url');
                        const full = resolveMediaUrl(url);
                        return { url: full, mediaType: (res.data?.mediaType as 'image' | 'video' | undefined) ?? inferMediaType(full, file.type) } as ComposeMediaItem;
                    });
            })
        );
        const items = results
            .map((r, i) => {
                if (r.status === 'rejected') toast.error(`Không thể tải ${fileArr[i].name}`);
                return r.status === 'fulfilled' ? r.value : null;
            })
            .filter((x): x is ComposeMediaItem => x !== null);
        if (items.length) {
            setComposeMediaItems(prev => [...prev, ...items]);
            setComposeImageUrl(items[0].url);
            setComposeImagePreview(items[0].url);
            setComposeMediaType(items[0].mediaType);
            toast.success(`Đã tải ${items.length}/${fileArr.length} file lên.`);
        }
    };

    // ── Draft save / restore ──────────────────────────────────────────────────
    const DRAFT_KEY = 'xpost_compose_draft';

    useEffect(() => {
        try {
            const saved = localStorage.getItem(DRAFT_KEY);
            if (!saved) return;
            const d = JSON.parse(saved);
            if (d.composeText) setComposeText(d.composeText);
            if (d.composeLink) setComposeLink(d.composeLink);
            if (d.composeTags) setComposeTags(d.composeTags);
            if (d.composeSchedule) setComposeSchedule(d.composeSchedule);
            if (d.composeMode) setComposeMode(d.composeMode);
            if (d.composePrivacy) setComposePrivacy(d.composePrivacy);
            if (d.composeAccounts) setComposeAccounts(d.composeAccounts);
        } catch { /* ignore corrupt draft */ }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const id = setInterval(() => {
            if (!composeText && !composeLink && !composeTags) return;
            try {
                localStorage.setItem(DRAFT_KEY, JSON.stringify({
                    composeText, composeLink, composeTags, composeSchedule,
                    composeMode, composePrivacy, composeAccounts,
                }));
            } catch { /* quota exceeded */ }
        }, 30000);
        return () => clearInterval(id);
    }, [composeText, composeLink, composeTags, composeSchedule, composeMode, composePrivacy, composeAccounts]);

    // ── Reset & set initial media type for reel ───────────────────────────────
    useEffect(() => {
        if (composeContentType === 'reel' || composeContentType === 'bulk_reel' || composeContentType === 'crosspost_reel') {
            setComposeMediaType('video');
        }
    }, [composeContentType]);

    const resetCompose = () => {
        setComposeText('');
        setComposeImageUrl('');
        setComposeImagePreview('');
        setComposeMediaType('image');
        setComposeMediaItems([]);
        setComposeLink('');
        setComposeTags('');
        setComposeSchedule('');
        setComposeAccounts([]);
        setComposePrivacy('public');
        setComposeMode('now');
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    };

    // ── Submit ────────────────────────────────────────────────────────────────
    const handleCompose = async () => {
        const mediaItems = composeMediaItems.length > 0
            ? composeMediaItems
            : composeImageUrl
                ? [{ url: composeImageUrl, mediaType: composeMediaType }]
                : [];
        const needsMedia = composeContentType !== 'post' && composeContentType !== 'live';
        const needsVideo = composeContentType === 'reel' || composeContentType === 'bulk_reel' || composeContentType === 'crosspost_reel';
        if (composeContentType !== 'story' && !composeText.trim() && mediaItems.length === 0) { toast.error('Vui lòng nhập nội dung hoặc thêm file phương tiện.'); return; }
        if (needsMedia && mediaItems.length === 0) { toast.error('Vui lòng thêm file phương tiện.'); return; }
        if (needsVideo && mediaItems.some(m => m.mediaType !== 'video')) { toast.error('Thước phim chỉ nhận video.'); return; }
        if (composeAccounts.length === 0) { toast.error('Vui lòng chọn ít nhất 1 tài khoản.'); return; }
        if (composeMode === 'schedule' && !composeSchedule) { toast.error('Vui lòng chọn thời gian đăng.'); return; }
        setPublishing(true);
        try {
            const scheduledTimeUtc = composeMode === 'now' ? new Date().toISOString() : new Date(composeSchedule).toISOString();
            const basePayload = {
                title: composeText.replace(/<[^>]*>/g, '').slice(0, 80) || composeMeta[composeContentType].title,
                content: composeText,
                linkUrl: composeLink || undefined,
                featuredImageUrl: mediaItems[0]?.url || undefined,
                socialAccountIds: composeAccounts,
                scheduledTimeUtc,
                status: composeMode === 'now' ? 2 : 1,
                allowComment: true,
                privacy: composePrivacy,
                contentType: composeContentType,
                tags: composeTags || undefined,
            };
            if (composeContentType === 'bulk_reel' && mediaItems.length > 1) {
                await Promise.all(mediaItems.map((item, index) => api.post('/social/publishing/posts', {
                    ...basePayload,
                    title: `${basePayload.title} #${index + 1}`,
                    featuredImageUrl: item.url,
                    media: [item],
                })));
            } else {
                await api.post('/social/publishing/posts', {
                    ...basePayload,
                    media: mediaItems,
                });
            }
            toast.success(composeMode === 'now' ? 'Đã gửi đăng bài!' : 'Đã lên lịch đăng bài!');
            resetCompose();
            onGoBack();
        } catch (err: any) {
            toast.error(err.response?.data?.message || err.response?.data?.detail || 'Không thể tạo bài viết.');
        } finally { setPublishing(false); }
    };

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <div className="flex-1 overflow-y-auto bg-gradient-to-br from-[#fbf3f1] via-[#eef3ff] to-[#eaf8f3] p-5">
            <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-[minmax(0,640px)_minmax(420px,1fr)] gap-6">
            <div className="space-y-4">
            <div className="flex items-center gap-3">
                <button onClick={onGoBack} className="p-2 hover:bg-white/70 rounded-full text-gray-600">
                    <ChevronLeft className="w-5 h-5" />
                </button>
                <div>
                    <h2 className="text-xl font-bold text-gray-900">{composeMeta[composeContentType].title}</h2>
                    {(composeContentType === 'reel' || composeContentType === 'crosspost_reel') && (
                        <div className="flex items-center gap-2 mt-2 text-sm">
                            <span className="px-3 py-1 rounded-md bg-blue-50 text-blue-700 font-medium">Tạo</span>
                            <span className="text-gray-400">•</span>
                            <span className="text-gray-400">Chỉnh sửa</span>
                            <span className="text-gray-400">•</span>
                            <span className="text-gray-400">Chia sẻ</span>
                        </div>
                    )}
                </div>
            </div>
            <div className="bg-white rounded-md border border-gray-200 shadow-sm p-5 space-y-5">

                {/* Account selector */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        {composeContentType === 'story' ? 'Chia sẻ lên' : 'Đăng lên'} <span className="text-red-400">*</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                        {allAccounts.map(a => {
                            const checked = composeAccounts.includes(a.id);
                            const isFb = a.platform === 1;
                            return (
                                <button key={a.id}
                                    onClick={() => setComposeAccounts(prev => checked ? prev.filter(id => id !== a.id) : [...prev, a.id])}
                                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm transition-colors ${checked
                                        ? isFb ? 'bg-blue-600 text-white border-blue-600' : 'bg-pink-600 text-white border-pink-600'
                                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                                    {isFb ? FB_ICON : IG_ICON}
                                    {a.accountName}
                                    {checked && <CheckCircle2 className="w-3.5 h-3.5" />}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Content */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">{composeMeta[composeContentType].textLabel}</label>
                    <textarea value={composeText} onChange={e => setComposeText(e.target.value)} rows={5}
                        placeholder={composeContentType === 'story' ? 'Thêm chữ hiển thị trên tin...' : composeContentType === 'reel' ? 'Cho người xem biết thước phim có nội dung là gì' : 'Bạn đang nghĩ gì? Nhập nội dung bài viết tại đây...'}
                        className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400 resize-none" />
                    <p className="text-xs text-gray-400 mt-1 text-right">{composeText.length} ký tự</p>
                </div>

                {/* Media */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1.5">
                        <Image className="w-4 h-4 text-gray-400" /> {composeMeta[composeContentType].mediaTitle}
                    </label>
                    <div className="flex gap-3">
                        <input value={composeImageUrl}
                            onChange={e => setComposeMedia(e.target.value)}
                            placeholder={composeContentType.includes('reel') ? 'Dán URL video hoặc tải lên...' : 'Dán URL ảnh/video hoặc tải lên...'}
                            className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-400" />
                        <label className="flex items-center gap-2 px-4 py-2.5 bg-gray-100 text-gray-700 text-sm rounded-xl cursor-pointer hover:bg-gray-200 transition-colors whitespace-nowrap">
                            {composeMediaType === 'video' ? <Video className="w-4 h-4" /> : <Image className="w-4 h-4" />} Tải lên
                            <input ref={composeFileRef} type="file" multiple={composeContentType === 'bulk_reel'} accept={composeContentType.includes('reel') ? 'video/*' : 'image/*,video/*'} className="hidden"
                                onChange={e => {
                                    if (!e.target.files?.length) return;
                                    composeContentType === 'bulk_reel' ? handleMultipleMediaUpload(e.target.files) : handleMediaUpload(e.target.files[0]);
                                }} />
                        </label>
                    </div>
                    {composeContentType === 'bulk_reel' && (
                        <p className="mt-2 text-xs text-gray-500">Có thể tải tối đa 50 video. Mỗi video sẽ được lưu thành một thước phim riêng để đăng/lên lịch.</p>
                    )}
                    {composeImagePreview && (
                        <div className="mt-3 relative inline-block">
                            {composeMediaType === 'video'
                                ? <video src={composeImagePreview} className="h-40 rounded-xl object-cover border border-gray-200" controls />
                                : <img src={composeImagePreview} alt="" className="h-40 rounded-xl object-cover border border-gray-200" />}
                            <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold uppercase text-white">{composeMediaType}</span>
                            <button onClick={() => { setComposeImageUrl(''); setComposeImagePreview(''); setComposeMediaType('image'); }}
                                className="absolute top-2 right-2 w-6 h-6 bg-black/60 text-white rounded-full flex items-center justify-center hover:bg-black text-xs">✕</button>
                        </div>
                    )}
                    {composeMediaItems.length > 1 && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                            {composeMediaItems.map((item, index) => (
                                <button key={`${item.url}-${index}`} onClick={() => { setComposeImageUrl(item.url); setComposeImagePreview(item.url); setComposeMediaType(item.mediaType); }}
                                    className="flex items-center gap-2 rounded-lg border border-gray-200 px-2 py-2 text-xs text-gray-600 hover:bg-gray-50">
                                    {item.mediaType === 'video' ? <Video className="w-4 h-4" /> : <Image className="w-4 h-4" />}
                                    File {index + 1}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Link */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1.5">
                        <Link className="w-4 h-4 text-gray-400" /> Link đính kèm (tuỳ chọn)
                    </label>
                    <input value={composeLink} onChange={e => setComposeLink(e.target.value)} placeholder="https://..."
                        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-400" />
                </div>

                {(composeContentType === 'reel' || composeContentType === 'bulk_reel' || composeContentType === 'crosspost_reel') && (
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Thẻ · không bắt buộc</label>
                        <input value={composeTags} onChange={e => setComposeTags(e.target.value)}
                            placeholder="Thêm từ khóa liên quan để mọi người dễ tìm thấy thước phim của bạn"
                            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-400" />
                    </div>
                )}

                {/* Privacy */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5 flex items-center gap-1.5">
                        <LockKeyhole className="w-4 h-4 text-gray-400" /> Cài đặt riêng tư
                    </label>
                    <select value={composePrivacy} onChange={e => setComposePrivacy(e.target.value as typeof composePrivacy)}
                        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-400 bg-white">
                        <option value="public">Công khai</option>
                        <option value="unpublished">Không hiển thị trên Fanpage</option>
                        <option value="private">Riêng tư</option>
                    </select>
                    <p className="mt-1 text-xs text-gray-400">Instagram không hỗ trợ riêng tư theo từng bài; thiết lập này áp dụng tốt nhất cho Facebook.</p>
                </div>

                {/* Schedule */}
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Thời gian đăng</label>
                    <div className="flex gap-2 mb-3">
                        <button onClick={() => setComposeMode('now')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${composeMode === 'now' ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                            <CheckCircle2 className="w-4 h-4" /> Đăng ngay
                        </button>
                        <button onClick={() => setComposeMode('schedule')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${composeMode === 'schedule' ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                            <Clock className="w-4 h-4" /> Lên lịch
                        </button>
                    </div>
                    {composeMode === 'schedule' && (
                        <input type="datetime-local" value={composeSchedule}
                            onChange={e => setComposeSchedule(e.target.value)}
                            min={new Date().toISOString().slice(0, 16)}
                            className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-400 w-full sm:w-auto" />
                    )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-3 pt-2 border-t border-gray-100">
                    <button onClick={handleCompose}
                        disabled={publishing || composeAccounts.length === 0}
                        className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 disabled:opacity-60 transition-colors">
                        {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : composeMode === 'now' ? <Send className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                        {composeMode === 'now' ? composeMeta[composeContentType].action : 'Lên lịch'}
                    </button>
                    <button onClick={resetCompose}
                        className="px-4 py-2.5 text-sm text-gray-500 hover:text-gray-700 transition-colors">
                        Xóa nội dung
                    </button>
                    {composeAccounts.length > 0 && (
                        <span className="text-xs text-gray-400">Đăng lên {composeAccounts.length} tài khoản</span>
                    )}
                </div>
            </div>
            </div>

            {/* Preview sidebar */}
            <aside className="hidden xl:block">
                <div className="sticky top-5 space-y-4">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-gray-700">
                            Xem trước{composeAccounts.length > 0 ? ` (${composeAccounts.length} tài khoản)` : ''}
                        </p>
                        <div className="flex rounded-md overflow-hidden border border-gray-300">
                            <button className="p-2 bg-white text-gray-500"><Tv className="w-4 h-4" /></button>
                            <button className="p-2 bg-gray-50 text-gray-500 border-l border-gray-300"><FileText className="w-4 h-4" /></button>
                        </div>
                    </div>

                    {composeAccounts.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-center text-gray-300">
                            <Eye className="w-12 h-12 mb-3" />
                            <p className="text-sm font-medium text-gray-400">Chọn tài khoản để xem trước</p>
                        </div>
                    ) : (
                        <div className="space-y-5 max-h-[calc(100vh-220px)] overflow-y-auto pr-1">
                            {(() => {
                                const isStory = composeContentType === 'story';
                                const isReel = composeContentType === 'reel' || composeContentType === 'bulk_reel' || composeContentType === 'crosspost_reel';
                                return composeAccounts.map(accountId => {
                                const acct = accountById.get(accountId);
                                if (!acct) return null;
                                const isIg = acct.platform === 3;
                                return (
                                    <div key={accountId} className="rounded-xl overflow-hidden border border-gray-200 shadow-sm bg-white">
                                        <div className={`px-3 py-2 flex items-center gap-2 text-white text-xs font-semibold ${isIg ? 'bg-gradient-to-r from-[#833ab4] via-[#fd1d1d] to-[#fcb045]' : 'bg-[#1877f2]'}`}>
                                            {isIg ? IG_ICON : FB_ICON}
                                            <span>{isIg ? 'Instagram' : 'Facebook'}</span>
                                            <span className="ml-auto opacity-75">{acct.accountName}</span>
                                        </div>

                                        {isStory ? (
                                            <div className="bg-[#eaf4ff] flex items-center justify-center py-4">
                                                {composeImagePreview ? (
                                                    <div className="relative w-44 h-[316px] rounded-2xl overflow-hidden bg-black shadow-lg">
                                                        {composeMediaType === 'video'
                                                            ? <video src={composeImagePreview} className="w-full h-full object-cover" />
                                                            : <img src={composeImagePreview} alt="" className="w-full h-full object-cover" />}
                                                        {composeText && <div className="absolute inset-x-3 bottom-6 rounded-lg bg-black/50 p-2 text-white text-xs">{composeText}</div>}
                                                        <div className="absolute top-3 inset-x-3 h-1 rounded-full bg-white/50" />
                                                        <div className="absolute top-6 left-3 flex items-center gap-1.5">
                                                            <div className="w-5 h-5 rounded-full bg-white/60 overflow-hidden">
                                                                {acct.avatarUrl && <img src={acct.avatarUrl} alt="" className="w-full h-full object-cover" />}
                                                            </div>
                                                            <span className="text-white text-[10px] font-medium drop-shadow">{acct.accountName}</span>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-col items-center py-6 text-gray-300">
                                                        <Video className="w-10 h-10 mb-2" />
                                                        <p className="text-xs text-gray-400">Tải media để xem trước</p>
                                                    </div>
                                                )}
                                            </div>
                                        ) : isReel ? (
                                            <div className="bg-black">
                                                <div className="flex items-center gap-2 px-3 py-2">
                                                    <div className="w-7 h-7 rounded-full bg-gray-700 overflow-hidden shrink-0">
                                                        {acct.avatarUrl ? <img src={acct.avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center">{isIg ? IG_ICON : FB_ICON}</div>}
                                                    </div>
                                                    <div>
                                                        <p className="text-xs font-semibold text-white">{acct.accountName}</p>
                                                        {composeText && <p className="text-[10px] text-gray-300 line-clamp-1">{composeText}</p>}
                                                    </div>
                                                </div>
                                                <div className="aspect-[9/16] bg-gray-900 flex items-center justify-center relative">
                                                    {composeImagePreview ? (
                                                        <video src={composeImagePreview} className="w-full h-full object-cover" />
                                                    ) : (
                                                        <div className="text-center text-gray-600">
                                                            <Video className="w-10 h-10 mx-auto mb-1" />
                                                            <p className="text-xs">Preview Reel</p>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="px-3 py-2.5 flex items-center gap-2.5">
                                                    <div className="w-9 h-9 rounded-full overflow-hidden bg-gray-100 shrink-0">
                                                        {acct.avatarUrl
                                                            ? <img src={acct.avatarUrl} alt="" className="w-full h-full object-cover" />
                                                            : <div className="w-full h-full flex items-center justify-center">{isIg ? IG_ICON : FB_ICON}</div>}
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-semibold text-gray-900">{acct.accountName}</p>
                                                        <p className="text-xs text-gray-400">{isIg ? 'Instagram · Vừa xong' : 'Vừa xong · 🌐'}</p>
                                                    </div>
                                                </div>
                                                {composeText && <p className="px-3 pb-2 text-sm text-gray-800 whitespace-pre-line line-clamp-4">{composeText}</p>}
                                                <div className="aspect-[1.45] bg-gray-100 flex items-center justify-center">
                                                    {composeImagePreview ? (
                                                        composeMediaType === 'video'
                                                            ? <video src={composeImagePreview} className="w-full h-full object-cover" controls />
                                                            : <img src={composeImagePreview} alt="" className="w-full h-full object-cover" />
                                                    ) : (
                                                        <div className="text-center text-gray-300">
                                                            <Image className="w-12 h-12 mx-auto mb-1" />
                                                            <p className="text-xs">Preview media</p>
                                                        </div>
                                                    )}
                                                </div>
                                                {isIg ? (
                                                    <div className="px-3 py-2 flex items-center gap-4 text-gray-500">
                                                        <Heart className="w-5 h-5" />
                                                        <MessageCircle className="w-5 h-5" />
                                                        <Send className="w-5 h-5" />
                                                        <Bookmark className="w-5 h-5 ml-auto" />
                                                    </div>
                                                ) : (
                                                    <div className="grid grid-cols-3 border-t border-gray-100 text-sm text-gray-500">
                                                        <button className="py-2.5 flex items-center justify-center gap-1.5 hover:bg-gray-50"><ThumbsUp className="w-4 h-4" />Thích</button>
                                                        <button className="py-2.5 flex items-center justify-center gap-1.5 hover:bg-gray-50"><MessageCircle className="w-4 h-4" />Bình luận</button>
                                                        <button className="py-2.5 flex items-center justify-center gap-1.5 hover:bg-gray-50"><Share2 className="w-4 h-4" />Chia sẻ</button>
                                                    </div>
                                                )}
                                            </>
                                        )}
                                    </div>
                                );
                            });
                            })()}
                        </div>
                    )}
                </div>
            </aside>
            </div>
        </div>
    );
}
