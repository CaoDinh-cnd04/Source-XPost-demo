import { useNavigate } from 'react-router-dom';
import { Users, Globe, MoreHorizontal, XCircle } from 'lucide-react';
import { FB_ICON, IG_ICON } from './constants';
import type { SocialAccount, FbPagePost, FbConversation, IgMedia, ContentSubView, Tab, InboxSource } from './types';

interface PagesManagementPanelProps {
    fbAccounts: SocialAccount[];
    igAccounts: SocialAccount[];
    tokenAlerts: { id: string; accountName: string; platform: number }[];
    fbPagePosts: FbPagePost[];
    allConversations: FbConversation[];
    igMedia: IgMedia[];
    setContentSubView: React.Dispatch<React.SetStateAction<ContentSubView>>;
    setTab: (tab: Tab) => void;
    setInboxSource: React.Dispatch<React.SetStateAction<InboxSource>>;
    setSelectedInboxAccount: (v: string | null | ((c: string | null) => string | null)) => void;
}

export function PagesManagementPanel({
    fbAccounts, igAccounts, tokenAlerts, fbPagePosts, allConversations, igMedia,
    setContentSubView, setTab, setInboxSource, setSelectedInboxAccount,
}: PagesManagementPanelProps) {
    const navigate = useNavigate();

    const allPages = [
        ...fbAccounts.map(a => ({ account: a, platform: 'facebook' as const, needsReconnect: tokenAlerts.some(t => t.id === a.id) })),
        ...igAccounts.map(a => ({ account: a, platform: 'instagram' as const, needsReconnect: tokenAlerts.some(t => t.id === a.id) })),
    ];

    const fbPostsByPage = fbPagePosts.reduce<Record<string, number>>((acc, p) => {
        const key = p._pageAccountIdentifier || '';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    }, {});

    const unreadByPage = allConversations.reduce<Record<string, number>>((acc, c) => {
        const key = c._pageId || '';
        acc[key] = (acc[key] || 0) + (c.unreadCount || 0);
        return acc;
    }, {});

    return (
        <div className="flex-1 overflow-auto bg-gray-50">
            <div className="p-6 max-w-6xl mx-auto">
                <div className="flex items-center justify-between mb-6">
                    <div>
                        <h2 className="text-xl font-bold text-gray-900">Quản lý trang</h2>
                        <p className="text-sm text-gray-500 mt-0.5">
                            Danh sách các trang Facebook và tài khoản Instagram đã kết nối.
                            {allPages.length > 0 && <span className="ml-1 font-medium text-gray-700">{allPages.length} trang</span>}
                        </p>
                    </div>
                    <button
                        onClick={() => navigate('/platforms')}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-md hover:bg-blue-700 transition-colors"
                    >
                        <Users className="w-4 h-4" /> Kết nối thêm trang
                    </button>
                </div>

                {tokenAlerts.length > 0 && (
                    <div className="mb-5 p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3">
                        <XCircle className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
                        <div className="flex-1">
                            <p className="text-sm font-semibold text-red-700">{tokenAlerts.length} trang cần kết nối lại</p>
                            <p className="text-xs text-red-500 mt-0.5">Token truy cập đã hết hạn: {tokenAlerts.map(t => t.accountName).join(', ')}</p>
                        </div>
                        <button onClick={() => navigate('/platforms')} className="text-xs font-semibold text-red-600 hover:underline shrink-0">
                            Kết nối lại →
                        </button>
                    </div>
                )}

                {allPages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-28 text-center">
                        <div className="w-20 h-20 rounded-full bg-gray-100 flex items-center justify-center mb-4">
                            <Globe className="w-10 h-10 text-gray-300" />
                        </div>
                        <h3 className="text-lg font-bold text-gray-900">Chưa có trang nào được kết nối</h3>
                        <p className="text-sm text-gray-500 mt-1 max-w-sm">
                            Kết nối trang Facebook hoặc tài khoản Instagram để bắt đầu quản lý nội dung và hộp thư.
                        </p>
                        <button onClick={() => navigate('/platforms')} className="mt-5 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-md hover:bg-blue-700">
                            Kết nối trang ngay
                        </button>
                    </div>
                ) : (
                    <>
                        {fbAccounts.length > 0 && (
                            <div className="mb-6">
                                <div className="flex items-center gap-2 mb-3">
                                    {FB_ICON}
                                    <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Trang Facebook ({fbAccounts.length})</h3>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                                    {fbAccounts.map(account => {
                                        const needsReconnect = tokenAlerts.some(t => t.id === account.id);
                                        const postCount = fbPostsByPage[account.accountIdentifier] || 0;
                                        const unread = unreadByPage[account.accountIdentifier] || 0;
                                        return (
                                            <div key={account.id} className={`bg-white rounded-xl border ${needsReconnect ? 'border-red-200' : 'border-gray-200'} shadow-sm hover:shadow-md transition-shadow p-5`}>
                                                <div className="flex items-start gap-3">
                                                    <div className="relative shrink-0">
                                                        {account.avatarUrl ? (
                                                            <img src={account.avatarUrl} alt="" className="w-14 h-14 rounded-full object-cover border border-gray-200" />
                                                        ) : (
                                                            <div className="w-14 h-14 rounded-full bg-[#1877F2] flex items-center justify-center text-white font-bold text-xl">
                                                                {account.accountName?.charAt(0)?.toUpperCase() || 'F'}
                                                            </div>
                                                        )}
                                                        <span className="absolute -bottom-1 -right-1 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-gray-200 shadow-sm">
                                                            {FB_ICON}
                                                        </span>
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <h3 className="font-semibold text-gray-900 truncate text-sm leading-tight">{account.accountName}</h3>
                                                        <p className="text-xs text-gray-400 mt-0.5">Facebook Page</p>
                                                        <div className="mt-1.5">
                                                            {needsReconnect ? (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-red-50 text-red-600 text-[10px] font-medium rounded border border-red-200">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />Token hết hạn
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-green-50 text-green-600 text-[10px] font-medium rounded border border-green-200">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />Đang hoạt động
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="mt-4 grid grid-cols-2 gap-2">
                                                    <div className="bg-gray-50 rounded-lg p-3 text-center">
                                                        <p className="text-xl font-bold text-gray-900 tabular-nums">{postCount}</p>
                                                        <p className="text-[11px] text-gray-500 mt-0.5">Bài viết đã tải</p>
                                                    </div>
                                                    <div className="bg-gray-50 rounded-lg p-3 text-center">
                                                        <p className={`text-xl font-bold tabular-nums ${unread > 0 ? 'text-blue-600' : 'text-gray-900'}`}>{unread}</p>
                                                        <p className="text-[11px] text-gray-500 mt-0.5">Tin chưa đọc</p>
                                                    </div>
                                                </div>
                                                <div className="mt-3 flex items-center gap-2">
                                                    <button onClick={() => setContentSubView('posts')}
                                                        className="flex-1 text-center text-xs font-medium px-2.5 py-2 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 transition-colors">
                                                        Xem nội dung
                                                    </button>
                                                    <button onClick={() => { setTab('inbox'); setInboxSource('messenger'); setSelectedInboxAccount(account.id); }}
                                                        className="flex-1 text-center text-xs font-medium px-2.5 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
                                                        Xem hộp thư
                                                    </button>
                                                    {needsReconnect ? (
                                                        <button onClick={() => navigate('/platforms')}
                                                            className="flex-1 text-center text-xs font-medium px-2.5 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors">
                                                            Kết nối lại
                                                        </button>
                                                    ) : (
                                                        <button onClick={() => navigate('/platforms')}
                                                            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                                                            title="Quản lý kết nối">
                                                            <MoreHorizontal className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {igAccounts.length > 0 && (
                            <div>
                                <div className="flex items-center gap-2 mb-3">
                                    {IG_ICON}
                                    <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Tài khoản Instagram ({igAccounts.length})</h3>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                                    {igAccounts.map(account => {
                                        const needsReconnect = tokenAlerts.some(t => t.id === account.id);
                                        const unread = unreadByPage[account.accountIdentifier] || 0;
                                        return (
                                            <div key={account.id} className={`bg-white rounded-xl border ${needsReconnect ? 'border-red-200' : 'border-gray-200'} shadow-sm hover:shadow-md transition-shadow p-5`}>
                                                <div className="flex items-start gap-3">
                                                    <div className="relative shrink-0">
                                                        {account.avatarUrl ? (
                                                            <img src={account.avatarUrl} alt="" className="w-14 h-14 rounded-full object-cover border border-gray-200" />
                                                        ) : (
                                                            <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] flex items-center justify-center text-white font-bold text-xl">
                                                                {account.accountName?.charAt(0)?.toUpperCase() || 'I'}
                                                            </div>
                                                        )}
                                                        <span className="absolute -bottom-1 -right-1 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-gray-200 shadow-sm">
                                                            {IG_ICON}
                                                        </span>
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <h3 className="font-semibold text-gray-900 truncate text-sm leading-tight">{account.accountName}</h3>
                                                        <p className="text-xs text-gray-400 mt-0.5">Instagram Business</p>
                                                        <div className="mt-1.5">
                                                            {needsReconnect ? (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-red-50 text-red-600 text-[10px] font-medium rounded border border-red-200">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />Token hết hạn
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-green-50 text-green-600 text-[10px] font-medium rounded border border-green-200">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />Đang hoạt động
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="mt-4 grid grid-cols-2 gap-2">
                                                    <div className="bg-gray-50 rounded-lg p-3 text-center">
                                                        <p className="text-xl font-bold text-gray-900 tabular-nums">{igMedia.filter(m => m._accountId === account.id).length}</p>
                                                        <p className="text-[11px] text-gray-500 mt-0.5">Bài viết đã tải</p>
                                                    </div>
                                                    <div className="bg-gray-50 rounded-lg p-3 text-center">
                                                        <p className={`text-xl font-bold tabular-nums ${unread > 0 ? 'text-purple-600' : 'text-gray-900'}`}>{unread}</p>
                                                        <p className="text-[11px] text-gray-500 mt-0.5">Tin chưa đọc</p>
                                                    </div>
                                                </div>
                                                <div className="mt-3 flex items-center gap-2">
                                                    <button onClick={() => navigate('/platforms/instagram')}
                                                        className="flex-1 text-center text-xs font-medium px-2.5 py-2 bg-purple-50 text-purple-700 rounded-lg hover:bg-purple-100 transition-colors">
                                                        Xem nội dung
                                                    </button>
                                                    <button onClick={() => { setTab('inbox'); setInboxSource('instagram'); setSelectedInboxAccount(account.id); }}
                                                        className="flex-1 text-center text-xs font-medium px-2.5 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors">
                                                        Xem hộp thư
                                                    </button>
                                                    {needsReconnect ? (
                                                        <button onClick={() => navigate('/platforms')}
                                                            className="flex-1 text-center text-xs font-medium px-2.5 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors">
                                                            Kết nối lại
                                                        </button>
                                                    ) : (
                                                        <button onClick={() => navigate('/platforms')}
                                                            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                                                            title="Quản lý kết nối">
                                                            <MoreHorizontal className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
