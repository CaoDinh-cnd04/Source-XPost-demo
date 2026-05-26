import { useState, useEffect, useCallback, useRef } from 'react';
import api, { API_BASE_URL } from '../lib/axios';
import toast from 'react-hot-toast';
import { Upload, Image, Film, File, Trash2, Copy, Search, Grid3X3, List } from 'lucide-react';

interface MediaFile {
    id: string;
    fileName: string;
    filePath: string;
    fileUrl: string;
    fileSize: number;
    contentType: string;
    createdAtUtc: string;
}

function formatSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function isImage(ct: string) { return ct.startsWith('image/'); }
function isVideo(ct: string) { return ct.startsWith('video/'); }

export default function MediaLibrary() {
    const [files, setFiles] = useState<MediaFile[]>([]);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [search, setSearch] = useState('');
    const [view, setView] = useState<'grid' | 'list'>('grid');
    const [selected, setSelected] = useState<MediaFile | null>(null);
    const [filter, setFilter] = useState<'all' | 'image' | 'video' | 'other'>('all');
    const fileInputRef = useRef<HTMLInputElement>(null);

    const fetchFiles = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api.get('/media');
            setFiles(Array.isArray(res.data) ? res.data : res.data.items || []);
        } catch {
            setFiles([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchFiles(); }, [fetchFiles]);

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const fileList = e.target.files;
        if (!fileList || fileList.length === 0) return;
        setUploading(true);
        try {
            const formData = new FormData();
            Array.from(fileList).forEach(f => formData.append('files', f));
            await api.post('/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
            toast.success(`Đã tải lên ${fileList.length} file!`);
            fetchFiles();
        } catch {
            toast.error('Tải lên thất bại.');
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleDelete = async (file: MediaFile) => {
        if (!confirm(`Xóa file "${file.fileName}"?`)) return;
        try {
            await api.delete(`/media/${file.id}`);
            toast.success('Đã xóa!');
            setFiles(prev => prev.filter(f => f.id !== file.id));
            if (selected?.id === file.id) setSelected(null);
        } catch {
            toast.error('Không thể xóa file.');
        }
    };

    const copyUrl = (url: string) => {
        const full = url.startsWith('http') ? url : `${API_BASE_URL}${url}`;
        navigator.clipboard.writeText(full);
        toast.success('Đã sao chép URL!');
    };

    const filtered = files.filter(f => {
        const matchSearch = f.fileName.toLowerCase().includes(search.toLowerCase());
        const matchType = filter === 'all' ? true
            : filter === 'image' ? isImage(f.contentType)
            : filter === 'video' ? isVideo(f.contentType)
            : !isImage(f.contentType) && !isVideo(f.contentType);
        return matchSearch && matchType;
    });

    const totalSize = files.reduce((acc, f) => acc + (f.fileSize || 0), 0);

    return (
        <div className="flex h-[calc(100vh-180px)] gap-6">
            {/* Main panel */}
            <div className="flex-1 flex flex-col min-w-0 space-y-4">
                {/* Toolbar */}
                <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex-1 flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <Search className="w-4 h-4 text-gray-400" />
                        <input value={search} onChange={e => setSearch(e.target.value)}
                            placeholder="Tìm kiếm file..." className="flex-1 text-sm outline-none bg-transparent" />
                    </div>

                    <div className="flex bg-gray-100 rounded-lg p-1">
                        {(['all', 'image', 'video', 'other'] as const).map(f => (
                            <button key={f} onClick={() => setFilter(f)}
                                className={`px-3 py-1.5 text-xs rounded-md transition-all ${filter === f ? 'bg-white shadow text-gray-900 font-medium' : 'text-gray-500'}`}>
                                {f === 'all' ? 'Tất cả' : f === 'image' ? 'Ảnh' : f === 'video' ? 'Video' : 'Khác'}
                            </button>
                        ))}
                    </div>

                    <div className="flex bg-gray-100 rounded-lg p-1">
                        <button onClick={() => setView('grid')} className={`p-1.5 rounded-md ${view === 'grid' ? 'bg-white shadow' : 'text-gray-400'}`}><Grid3X3 className="w-4 h-4" /></button>
                        <button onClick={() => setView('list')} className={`p-1.5 rounded-md ${view === 'list' ? 'bg-white shadow' : 'text-gray-400'}`}><List className="w-4 h-4" /></button>
                    </div>

                    <label className={`flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-xl cursor-pointer hover:bg-black transition-colors ${uploading ? 'opacity-70 pointer-events-none' : ''}`}>
                        {uploading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Upload className="w-4 h-4" />}
                        {uploading ? 'Đang tải...' : 'Tải lên'}
                        <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleUpload}
                            accept="image/*,video/*,.pdf,.doc,.docx" />
                    </label>
                </div>

                {/* Stats bar */}
                <div className="flex items-center gap-4 text-sm text-gray-500">
                    <span>{filtered.length} file</span>
                    <span>·</span>
                    <span>{formatSize(totalSize)} tổng dung lượng</span>
                </div>

                {/* File grid/list */}
                <div className="flex-1 overflow-y-auto">
                    {loading ? (
                        <div className="flex items-center justify-center h-48"><div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-500 border-t-transparent" /></div>
                    ) : filtered.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48 text-gray-400">
                            <Image className="w-12 h-12 mb-3 opacity-30" />
                            <p>Chưa có file nào.</p>
                            <p className="text-xs mt-1">Click "Tải lên" để thêm file mới.</p>
                        </div>
                    ) : view === 'grid' ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                            {filtered.map(file => {
                                const url = file.fileUrl?.startsWith('http') ? file.fileUrl : `${API_BASE_URL}${file.fileUrl}`;
                                const isImg = isImage(file.contentType);
                                const isVid = isVideo(file.contentType);
                                return (
                                    <div key={file.id}
                                        onClick={() => setSelected(file)}
                                        className={`group relative aspect-square rounded-xl overflow-hidden border-2 cursor-pointer transition-all ${selected?.id === file.id ? 'border-blue-500 shadow-lg' : 'border-transparent hover:border-gray-200'}`}
                                        style={{ backgroundColor: '#f9fafb' }}>
                                        {isImg ? (
                                            <img src={url} alt={file.fileName} className="w-full h-full object-cover" />
                                        ) : isVid ? (
                                            <div className="w-full h-full flex items-center justify-center bg-gray-900">
                                                <Film className="w-8 h-8 text-white opacity-60" />
                                            </div>
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center">
                                                <File className="w-8 h-8 text-gray-300" />
                                            </div>
                                        )}
                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                            <button onClick={e => { e.stopPropagation(); copyUrl(file.fileUrl); }}
                                                className="p-1.5 bg-white/90 rounded-lg hover:bg-white"><Copy className="w-3.5 h-3.5" /></button>
                                            <button onClick={e => { e.stopPropagation(); handleDelete(file); }}
                                                className="p-1.5 bg-red-500 text-white rounded-lg hover:bg-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                                        </div>
                                        <div className="absolute bottom-0 left-0 right-0 p-1.5 bg-gradient-to-t from-black/60 to-transparent">
                                            <p className="text-white text-[10px] truncate">{file.fileName}</p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                            <table className="w-full text-sm">
                                <thead className="bg-gray-50 border-b border-gray-100">
                                    <tr>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">File</th>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Loại</th>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Dung lượng</th>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Ngày</th>
                                        <th className="px-4 py-3"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                    {filtered.map(file => {
                                        const url = file.fileUrl?.startsWith('http') ? file.fileUrl : `${API_BASE_URL}${file.fileUrl}`;
                                        const isImg = isImage(file.contentType);
                                        return (
                                            <tr key={file.id} onClick={() => setSelected(file)}
                                                className={`cursor-pointer hover:bg-gray-50 transition-colors ${selected?.id === file.id ? 'bg-blue-50' : ''}`}>
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100 shrink-0 flex items-center justify-center">
                                                            {isImg ? <img src={url} alt="" className="w-full h-full object-cover" /> : <File className="w-5 h-5 text-gray-400" />}
                                                        </div>
                                                        <span className="font-medium text-gray-800 truncate max-w-[200px]">{file.fileName}</span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 text-gray-500">{file.contentType}</td>
                                                <td className="px-4 py-3 text-gray-500">{formatSize(file.fileSize || 0)}</td>
                                                <td className="px-4 py-3 text-gray-500">{new Date(file.createdAtUtc).toLocaleDateString('vi-VN')}</td>
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-2 justify-end">
                                                        <button onClick={e => { e.stopPropagation(); copyUrl(file.fileUrl); }} className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg"><Copy className="w-3.5 h-3.5" /></button>
                                                        <button onClick={e => { e.stopPropagation(); handleDelete(file); }} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="w-3.5 h-3.5" /></button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {/* Detail panel */}
            {selected && (
                <div className="w-64 shrink-0 bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-4 overflow-y-auto">
                    <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-gray-900 text-sm">Chi tiết</h4>
                        <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600">
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
                        </button>
                    </div>
                    {isImage(selected.contentType) && (
                        <div className="aspect-square rounded-xl overflow-hidden bg-gray-100">
                            <img src={selected.fileUrl?.startsWith('http') ? selected.fileUrl : `${API_BASE_URL}${selected.fileUrl}`}
                                alt={selected.fileName} className="w-full h-full object-contain" />
                        </div>
                    )}
                    {isVideo(selected.contentType) && (
                        <div className="aspect-square rounded-xl overflow-hidden bg-gray-900 flex items-center justify-center">
                            <Film className="w-12 h-12 text-white opacity-40" />
                        </div>
                    )}
                    <div className="space-y-2 text-xs">
                        <div><p className="text-gray-400">Tên file</p><p className="font-medium text-gray-800 break-all mt-0.5">{selected.fileName}</p></div>
                        <div><p className="text-gray-400">Loại</p><p className="font-medium text-gray-800 mt-0.5">{selected.contentType}</p></div>
                        <div><p className="text-gray-400">Dung lượng</p><p className="font-medium text-gray-800 mt-0.5">{formatSize(selected.fileSize || 0)}</p></div>
                        <div><p className="text-gray-400">Ngày tải lên</p><p className="font-medium text-gray-800 mt-0.5">{new Date(selected.createdAtUtc).toLocaleDateString('vi-VN')}</p></div>
                    </div>
                    <div className="space-y-2">
                        <button onClick={() => copyUrl(selected.fileUrl)}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-gray-900 text-white text-xs rounded-xl hover:bg-black transition-colors">
                            <Copy className="w-3.5 h-3.5" /> Sao chép URL
                        </button>
                        <button onClick={() => handleDelete(selected)}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 border border-red-200 text-red-600 text-xs rounded-xl hover:bg-red-50 transition-colors">
                            <Trash2 className="w-3.5 h-3.5" /> Xóa file
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
