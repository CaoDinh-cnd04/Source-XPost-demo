// ── Shared types for Facebook/Instagram manager ──────────────────────────────

export interface SocialAccount {
    id: string;
    accountName: string;
    accountIdentifier: string;
    platform: number; // 1=Facebook, 3=Instagram
    avatarUrl: string | null;
    accessToken?: string;
}

export interface FbComment {
    id: string;
    message?: string;
    isHidden: boolean;
    createdTime: string;
    fromId?: string;
    fromName?: string;
    fromPicture?: string;
    likeCount?: number;
    parentId?: string;
    replies?: FbComment[];
}

export interface FbConversation {
    id: string;
    snippet?: string | null;
    updatedTime: string;
    participantId?: string;
    participantName?: string;
    participantPicture?: string;
    unreadCount: number;
    _pageId?: string;
    _pageName?: string;
    _platform?: number; // 1=Facebook, 3=Instagram
}

export interface FbMessage {
    id: string;
    message?: string;
    createdTime: string;
    fromId?: string;
    fromName?: string;
    isFromPage: boolean;
    fromPicture?: string | null;
}

export interface SystemPost {
    id: string;
    content: string;
    title?: string;
    featuredImageUrl?: string;
    linkUrl?: string;
    privacy?: string;
    contentType?: string;
    tags?: string;
    mediaJson?: string;
    displayStartUtc?: string;
    status: number;
    targets?: {
        id?: string;
        socialAccountId: string;
        accountName?: string;
        platform: number;
        status: number;
        lastError?: string;
        publishedUrl?: string;
        publishedPostId?: string;
        scheduledTimeUtc?: string;
        processedAtUtc?: string;
    }[];
    createdAt?: string;
    createdAtUtc: string;
    updatedAt?: string;
    updatedAtUtc?: string;
}

export interface FbPagePost {
    id: string;
    message?: string;
    story?: string;
    fullPicture?: string;
    permalink?: string;
    createdTime: string;
    likeCount?: number;
    commentCount?: number;
    shareCount: number;
    reach: number;
    views?: number;
    videoViews: number;
    viewers?: number;
    follows?: number;
    engagements?: number;
    reactions?: number;
    saves?: number;
    linkClicks?: number;
    watchTime?: number;
    averageVideoWatchTime?: number;
    threeSecondVideoViews?: number;
    estimatedEarnings?: number;
    hasInsightsData?: boolean;
    _pageId?: string;
    _pageAccountIdentifier?: string;
    _pageName?: string;
}

export interface IgMedia {
    id: string;
    mediaType: string;
    mediaUrl?: string;
    thumbnailUrl?: string;
    caption?: string;
    likeCount: number;
    commentsCount: number;
    permalink?: string;
    timestamp: string;
    _accountId?: string;
    _accountName?: string;
}

export interface IgComment {
    id: string;
    text: string;
    timestamp: string;
    username: string;
    likeCount?: number;
    profilePictureUrl?: string | null;
    replies?: IgComment[];
}

export interface CommentThreadContext {
    id: string;
    content: string;
    facebookPostId: string;
    pageAccountIdentifier: string;
    pageName?: string;
    permalink?: string;
}

export interface FbPostDetailResponse {
    post: FbPagePost;
    comments: FbComment[];
    page: {
        id: string;
        accountName: string;
        accountIdentifier: string;
        avatarUrl: string | null;
    };
    snapshotId?: string;
    syncedAtUtc?: string;
    fromCache?: boolean;
    cacheError?: string;
}

export interface FbInsightHistory {
    date: string;
    likeCount: number;
    commentCount: number;
    shareCount: number;
    reach: number;
    views: number;
    videoViews: number;
    engagements: number;
    reactions: number;
    saves: number;
    follows: number;
    linkClicks: number;
}

export interface ComposeMediaItem {
    url: string;
    mediaType: 'image' | 'video';
}

export interface PostColumnDef {
    key: string;
    label: string;
    group: 'content' | 'performance' | 'engagement' | 'video' | 'money';
    locked?: boolean;
    defaultVisible?: boolean;
    apiField?: keyof FbPagePost;
    title?: string;
}

export type Tab = 'inbox' | 'posts' | 'compose';
export type PostFilter = 'all' | 'published' | 'scheduled' | 'pending' | 'failed' | 'deleted';
export type PlatformFilter = 'all' | 'facebook' | 'instagram';
export type ContentSubView = 'posts' | 'stories' | 'ab_test' | 'grid' | 'reminders' | 'reels' | 'playlists' | 'series' | 'crosspost' | 'insights' | 'pages';
export type DateRange = '7days' | '28days' | '90days' | 'all' | 'custom';
export type ComposeContentType = 'post' | 'story' | 'reel' | 'bulk_reel' | 'crosspost_reel' | 'live';
export type InboxSource = 'all' | 'messenger' | 'instagram' | 'comments_fb' | 'comments_ig' | 'pages';
