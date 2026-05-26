import { API_BASE_URL } from '../../../lib/axios';
import type { FbComment, FbMessage } from './types';

// ── SWR Cache ─────────────────────────────────────────────────────────────────
// Stale-While-Revalidate: show cached data instantly, refresh in background.
// sessionStorage survives F5/Ctrl+R within the same browser tab.
export function swrGet<T>(key: string): T | null {
    try {
        const raw = sessionStorage.getItem(`xpost_${key}`);
        if (!raw) return null;
        return (JSON.parse(raw) as { data: T }).data;
    } catch { return null; }
}

export function swrSet<T>(key: string, data: T): void {
    try { sessionStorage.setItem(`xpost_${key}`, JSON.stringify({ data })); }
    catch { /* quota exceeded — silent */ }
}

export function swrDel(prefix: string): void {
    try {
        const keys = Object.keys(sessionStorage).filter(k => k.startsWith(`xpost_${prefix}`));
        keys.forEach(k => sessionStorage.removeItem(k));
    } catch { /* ignore */ }
}

// ── Time formatting ────────────────────────────────────────────────────────────
export function timeAgo(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'vừa xong';
    if (mins < 60) return `${mins} phút trước`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} giờ trước`;
    return `${Math.floor(hrs / 24)} ngày trước`;
}

// ── Number formatting ──────────────────────────────────────────────────────────
export function socialFmtNum(n?: number): string {
    const value = Number(n || 0);
    return value >= 1000 ? (value / 1000).toFixed(1) + 'k' : value.toString();
}

// ── Media URL resolution ───────────────────────────────────────────────────────
export function resolveMediaUrl(url?: string | null): string {
    if (!url) return '';
    if (url.startsWith('http') || url.startsWith('blob:') || url.startsWith('data:')) return url;
    return `${API_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function inferMediaType(url: string): 'image' | 'video' {
    return /\.(mp4|webm|ogg|mov|avi|wmv|flv|mkv)$/i.test(url) ? 'video' : 'image';
}

// ── Conversation helpers ───────────────────────────────────────────────────────
export function conversationPreview(messages: FbMessage[]): string {
    const sorted = [...messages].sort((a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime());
    const textMsg = sorted.find(m => m.message?.trim());
    if (textMsg) return textMsg.message!.trim();
    return sorted.length > 0 ? '[Hình ảnh / Video]' : '';
}

// ── Comment helpers ────────────────────────────────────────────────────────────
export function flattenComments(items: FbComment[]): FbComment[] {
    return items.flatMap(c => [c, ...(c.replies ? flattenComments(c.replies) : [])]);
}

export function hasSensitiveInfo(message?: string | null): boolean {
    const text = message || '';
    return /(\+?84|0)(\s|\.)?\d{2,3}(\s|\.|-)?\d{3}(\s|\.|-)?\d{3,4}\b/.test(text)
        || /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text);
}

export function normalizeFacebookPostId(id?: string | null): string {
    if (!id) return '';
    const value = id.trim();
    return value.includes('_') ? value.split('_').pop() || value : value;
}
