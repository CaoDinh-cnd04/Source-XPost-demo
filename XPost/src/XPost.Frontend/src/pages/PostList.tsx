import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { API_BASE_URL } from '../lib/axios';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/common/ConfirmModal';

import { formatDateTimeVN } from '../lib/dateUtils';

interface PostTarget {
    socialAccountId: string;
    scheduledTimeUtc: string;
    status: number;
    platform: number;
    lastError?: string;
    publishedUrl?: string;
}

interface Post {
    id: string;
    title?: string;
    content: string;
    featuredImageUrl?: string;
    displayStartUtc?: string;
    displayEndUtc?: string;
    status: number;
    categoryId?: string;
    createdAtUtc: string;
    targets?: PostTarget[];
}

interface PagedResult<T> {
    items: T[];
    totalCount: number;
    totalPages: number;
    pageIndex: number;
    pageSize: number;
}

const STATUS_BADGE: Record<number, React.ReactElement> = {
    0: <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-800 border border-yellow-200">Nháp</span>,
    1: <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-800 border border-blue-200">Chờ duyệt</span>,
    2: <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800 border border-green-200">Đã xuất bản</span>,
    3: <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-gray-100 text-gray-600 border border-gray-200">Ẩn</span>,
    4: <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800 border border-red-200">Lỗi</span>,
};

const SOCIAL_PLATFORMS: Record<number, { name: string, icon: React.ReactElement }> = {
    1: {
        name: 'Facebook',
        icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
    },
    8: {
        name: 'Telegram',
        icon: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M11.944 0A12 12 0 000 12a12 12 0 0012 12 12 12 0 0012-12A12 12 0 0012 0a12 12 0 00-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 01.171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.888-.662 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
    }
};

const TARGET_STATUS_COLORS: Record<number, string> = {
    0: "text-gray-400 bg-gray-100", // Pending
    1: "text-blue-500 bg-blue-100", // Processing
    2: "text-green-500 bg-green-100", // Published
    3: "text-red-500 bg-red-100", // Failed
};

export default function PostList() {
    const [data, setData] = useState<PagedResult<Post> | null>(null);
    const [loading, setLoading] = useState(true);

    // Filters & Pagination State
    const [filterKeyword, setFilterKeyword] = useState('');
    const [filterStatus, setFilterStatus] = useState<string>('');
    const [pageIndex, setPageIndex] = useState(1);
    const pageSize = 10;

    // Modal states
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [postToDelete, setPostToDelete] = useState<string | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // Bulk select
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isBulkPublishing, setIsBulkPublishing] = useState(false);

    const fetchPosts = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            params.append('pageIndex', pageIndex.toString());
            params.append('pageSize', pageSize.toString());
            if (filterKeyword) params.append('keyword', filterKeyword);
            if (filterStatus !== '') params.append('status', filterStatus);

            const res = await api.get(`/posts?${params.toString()}`);
            setData(res.data);
        } catch (error) {
            console.error('Failed to fetch posts', error);
        } finally {
            setLoading(false);
        }
    }, [pageIndex, pageSize, filterKeyword, filterStatus]);

    useEffect(() => {
        fetchPosts();
    }, [fetchPosts]);

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        setPageIndex(1);
        fetchPosts();
    };

    const navigate = useNavigate();

    const openDeleteModal = (postId: string) => {
        setPostToDelete(postId);
        setDeleteModalOpen(true);
    };

    const confirmDelete = async () => {
        if (!postToDelete) return;
        setIsDeleting(true);
        try {
            await api.delete(`/posts/${postToDelete}`);
            toast.success('Xóa bài viết thành công.');
            fetchPosts();
        } catch (err) {
            console.error('Delete failed', err);
            toast.error('Xóa bài viết thất bại.');
        } finally {
            setIsDeleting(false);
            setDeleteModalOpen(false);
            setPostToDelete(null);
        }
    };

    const toggleSelect = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const toggleSelectAll = () => {
        const allIds = data?.items.map(p => p.id) ?? [];
        if (selectedIds.size === allIds.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(allIds));
        }
    };

    const handleBulkPublish = async () => {
        if (selectedIds.size === 0) return;
        setIsBulkPublishing(true);
        let success = 0, failed = 0;
        for (const id of selectedIds) {
            try {
                await api.post(`/posts/${id}/publish`);
                success++;
            } catch {
                failed++;
            }
        }
        toast.success(`Đã đăng ${success} bài${failed > 0 ? `, ${failed} lỗi` : ''}.`);
        setSelectedIds(new Set());
        fetchPosts();
        setIsBulkPublishing(false);
    };

    return (
        <div className="space-y-6 w-full animate-in fade-in zoom-in-95 duration-300">
            <ConfirmModal
                isOpen={deleteModalOpen}
                title="Xác nhận xóa"
                message="Bạn có chắc chắn muốn xóa bài viết này không? Hành động này không thể hoàn tác."
                confirmText="Xóa"
                isConfirming={isDeleting}
                onConfirm={confirmDelete}
                onCancel={() => setDeleteModalOpen(false)}
            />

            {/* Top Toolbar: Search & Filters */}
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-col md:flex-row gap-4 items-center justify-between">
                <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3 w-full md:w-auto flex-1">
                    <div className="relative flex-1 max-w-md">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <svg className="h-4 w-4 text-gray-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
                            </svg>
                        </div>
                        <input
                            type="text"
                            placeholder="Tìm kiếm tiêu đề hoặc nội dung..."
                            value={filterKeyword}
                            onChange={(e) => setFilterKeyword(e.target.value)}
                            className="block w-full pl-10 pr-3 py-2 border border-gray-200 rounded-xl leading-5 bg-gray-50 placeholder-gray-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 sm:text-sm transition-colors"
                        />
                    </div>

                    <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="block w-full sm:w-48 pl-3 pr-10 py-2 text-base border-gray-200 bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 sm:text-sm rounded-xl transition-colors border"
                    >
                        <option value="">Tất cả trạng thái</option>
                        <option value="0">Nháp</option>
                        <option value="1">Chờ duyệt</option>
                        <option value="2">Đã xuất bản</option>
                        <option value="3">Ẩn</option>
                    </select>

                    <button
                        type="submit"
                        className="inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-xl shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
                    >
                        Lọc
                    </button>
                </form>

                <button
                    className="w-full md:w-auto inline-flex items-center justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-xl text-blue-600 bg-blue-100 hover:bg-blue-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
                    onClick={() => navigate('/posts/create')}
                >
                    <svg className="-ml-1 mr-2 h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clipRule="evenodd" />
                    </svg>
                    Tạo bài mới
                </button>
            </div>

            {/* Bulk action toolbar */}
            {selectedIds.size > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded-2xl px-5 py-3 flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-blue-700">Đã chọn {selectedIds.size} bài</span>
                    <div className="flex items-center gap-2">
                        <button onClick={handleBulkPublish} disabled={isBulkPublishing}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 disabled:opacity-60 transition-colors">
                            {isBulkPublishing && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                            Đăng tất cả ({selectedIds.size})
                        </button>
                        <button onClick={() => setSelectedIds(new Set())}
                            className="px-3 py-2 text-sm text-blue-600 hover:text-blue-800 transition-colors">
                            Bỏ chọn
                        </button>
                    </div>
                </div>
            )}

            {/* Data Table */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                {loading && !data ? (
                    <div className="flex items-center justify-center h-64">
                        <div className="animate-spin rounded-full h-8 w-8 border-2 border-blue-500 border-t-transparent" />
                    </div>
                ) : data?.items.length === 0 ? (
                    <div className="text-center py-16">
                        <div className="mx-auto h-24 w-24 text-gray-200 mb-4 items-center justify-center flex bg-gray-50 rounded-full">
                            <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                            </svg>
                        </div>
                        <h3 className="mt-2 text-sm font-medium text-gray-900">Không tìm thấy bài viết</h3>
                        <p className="mt-1 text-sm text-gray-500">Hãy thử thay đổi bộ lọc tìm kiếm của bạn.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-100">
                            <thead className="bg-gray-50">
                                <tr>
                                    <th scope="col" className="px-4 py-4 w-10">
                                        <input type="checkbox"
                                            checked={!!data && data.items.length > 0 && selectedIds.size === data.items.length}
                                            onChange={toggleSelectAll}
                                            className="w-4 h-4 rounded border-gray-300 text-blue-600 cursor-pointer" />
                                    </th>
                                    <th scope="col" className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                        Ảnh / Nội dung
                                    </th>
                                    <th scope="col" className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                        Thời gian
                                    </th>
                                    <th scope="col" className="px-6 py-4 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                        Trạng thái & MXH
                                    </th>
                                    <th scope="col" className="relative px-6 py-4">
                                        <span className="sr-only">Hành động</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-100">
                                {data?.items.map((post) => (
                                    <tr key={post.id} className={`hover:bg-gray-50/50 transition-colors ${selectedIds.has(post.id) ? 'bg-blue-50/40' : ''}`}>
                                        <td className="px-4 py-4 w-10">
                                            <input type="checkbox"
                                                checked={selectedIds.has(post.id)}
                                                onChange={() => toggleSelect(post.id)}
                                                className="w-4 h-4 rounded border-gray-300 text-blue-600 cursor-pointer" />
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex items-center">
                                                <div className="flex-shrink-0 h-14 w-14 bg-gray-100 rounded-lg overflow-hidden border border-gray-200 flex items-center justify-center">
                                                    {post.featuredImageUrl ? (
                                                        <img className="h-14 w-14 object-cover" src={post.featuredImageUrl.startsWith('http') ? post.featuredImageUrl : `${API_BASE_URL}${post.featuredImageUrl}`} alt="" />
                                                    ) : (
                                                        <svg className="h-6 w-6 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                        </svg>
                                                    )}
                                                </div>
                                                <div className="ml-4 max-w-xs md:max-w-md lg:max-w-lg">
                                                    <div className="text-sm font-semibold text-gray-900 truncate">{post.title || 'Không có tiêu đề'}</div>
                                                    <div className="text-sm text-gray-500 truncate mt-0.5">{post.content}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            {/* Show CreatedAtUtc */}
                                            {post.createdAtUtc && (() => {
                                                const created = formatDateTimeVN(post.createdAtUtc);
                                                return created ? (
                                                    <div className={post.displayStartUtc ? "mb-2" : ""}>
                                                        <span className="text-xs font-medium text-gray-500">Ngày tạo:</span>
                                                        <div className="text-sm text-gray-900">{created.date} <span className="text-xs text-gray-500">{created.time}</span></div>
                                                    </div>
                                                ) : null;
                                            })()}

                                            {/* Show DisplayStartUtc (Lịch đăng) if available */}
                                            {post.displayStartUtc && (() => {
                                                const start = formatDateTimeVN(post.displayStartUtc);
                                                const end = post.displayEndUtc ? formatDateTimeVN(post.displayEndUtc) : null;
                                                return start ? (
                                                    <div className="pt-2 border-t border-gray-100">
                                                        <span className="text-xs font-medium text-blue-500">Lịch đăng:</span>
                                                        <div className="text-sm text-gray-900">{start.date} <span className="text-xs text-gray-500">{start.time}</span></div>
                                                        {end && (
                                                            <div className="text-xs text-gray-400 mt-0.5">→ {end.date} {end.time}</div>
                                                        )}
                                                    </div>
                                                ) : null;
                                            })()}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="flex flex-col gap-3">
                                                <div>{STATUS_BADGE[post.status] || STATUS_BADGE[0]}</div>
                                                
                                                {/* Social targets rendering */}
                                                {post.targets && post.targets.length > 0 && (
                                                    <div className="flex flex-wrap gap-1 mt-1">
                                                        {post.targets.map((t, idx) => {
                                                            const pInfo = SOCIAL_PLATFORMS[t.platform];
                                                            const colorClass = TARGET_STATUS_COLORS[t.status] || "text-gray-400 bg-gray-100";
                                                            const isError = t.status === 3;
                                                            const isSuccess = t.status === 2;
                                                            
                                                            return (
                                                                <div 
                                                                    key={idx} 
                                                                    className={`relative group inline-flex items-center justify-center w-7 h-7 rounded-full cursor-help transition-transform hover:scale-110 ${colorClass}`}
                                                                >
                                                                    {pInfo ? pInfo.icon : <span className="text-xs">?</span>}
                                                                    
                                                                    {/* Tooltip */}
                                                                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1.5 text-xs text-white bg-gray-900 rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity z-10 shadow-lg">
                                                                        <div className="font-semibold mb-0.5">{pInfo?.name || 'Mạng xã hội'}</div>
                                                                        {isError && <div className="text-red-300 max-w-[200px] whitespace-normal">Lỗi: {t.lastError}</div>}
                                                                        {isSuccess && <div>Đã đăng thành công</div>}
                                                                        {t.status === 0 && <div>Đang chờ đăng...</div>}
                                                                        {t.status === 1 && <div>Đang xử lý...</div>}
                                                                        {/* Arrow */}
                                                                        <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900"></div>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                            <div className="flex justify-end gap-2">
                                                <button onClick={() => navigate(`/posts/edit/${post.id}`)} className="text-blue-600 hover:text-blue-900 p-1.5 hover:bg-blue-50 rounded-lg transition-colors">
                                                    Sửa
                                                </button>
                                                <button onClick={() => openDeleteModal(post.id)} className="text-red-600 hover:text-red-900 p-1.5 hover:bg-red-50 rounded-lg transition-colors">
                                                    Xóa
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Pagination */}
                {data && data.totalPages > 1 && (
                    <div className="bg-white px-4 py-3 flex items-center justify-between border-t border-gray-100 sm:px-6">
                        <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
                            <div>
                                <p className="text-sm text-gray-700">
                                    Hiển thị trang <span className="font-semibold">{data.pageIndex}</span> / <span className="font-semibold">{data.totalPages}</span> (Tổng số {data.totalCount} bài)
                                </p>
                            </div>
                            <div>
                                <nav className="relative z-0 inline-flex rounded-lg shadow-sm -space-x-px" aria-label="Pagination">
                                    <button
                                        onClick={() => setPageIndex(p => Math.max(1, p - 1))}
                                        disabled={pageIndex === 1}
                                        className={`relative inline-flex items-center px-2 py-2 rounded-l-lg border ${pageIndex === 1 ? 'border-gray-100 bg-gray-50 text-gray-300' : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'} text-sm font-medium`}
                                    >
                                        <span className="sr-only">Previous</span>
                                        <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                            <path fillRule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clipRule="evenodd" />
                                        </svg>
                                    </button>

                                    {[...Array(data.totalPages)].map((_, i) => (
                                        <button
                                            key={i}
                                            onClick={() => setPageIndex(i + 1)}
                                            className={`relative inline-flex items-center px-4 py-2 border ${pageIndex === i + 1 ? 'z-10 bg-blue-50 border-blue-500 text-blue-600' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'} text-sm font-medium`}
                                        >
                                            {i + 1}
                                        </button>
                                    ))}

                                    <button
                                        onClick={() => setPageIndex(p => Math.min(data.totalPages, p + 1))}
                                        disabled={pageIndex === data.totalPages}
                                        className={`relative inline-flex items-center px-2 py-2 rounded-r-lg border ${pageIndex === data.totalPages ? 'border-gray-100 bg-gray-50 text-gray-300' : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'} text-sm font-medium`}
                                    >
                                        <span className="sr-only">Next</span>
                                        <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                            <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
                                        </svg>
                                    </button>
                                </nav>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
