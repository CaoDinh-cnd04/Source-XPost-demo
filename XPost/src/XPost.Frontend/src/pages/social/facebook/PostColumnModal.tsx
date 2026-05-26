import { Search, GripVertical, X } from 'lucide-react';
import { POST_COLUMN_DEFS } from './constants';
import type { PostColumnDef } from './types';

interface PostColumnModalProps {
    columnSearch: string;
    setColumnSearch: React.Dispatch<React.SetStateAction<string>>;
    setColumnModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    draftPostColumns: string[];
    setDraftPostColumns: React.Dispatch<React.SetStateAction<string[]>>;
    visiblePostColumns: string[];
    setVisiblePostColumns: React.Dispatch<React.SetStateAction<string[]>>;
}

export function PostColumnModal({
    columnSearch, setColumnSearch, setColumnModalOpen,
    draftPostColumns, setDraftPostColumns,
    visiblePostColumns: _visiblePostColumns, setVisiblePostColumns,
}: PostColumnModalProps) {
    const toggleDraftColumn = (key: string) => {
        const def = POST_COLUMN_DEFS.find(c => c.key === key);
        if (def?.locked) return;
        setDraftPostColumns(prev => prev.includes(key) ? prev.filter(x => x !== key) : [...prev, key]);
    };

    const removeDraftColumn = (key: string) => {
        const def = POST_COLUMN_DEFS.find(c => c.key === key);
        if (def?.locked) return;
        setDraftPostColumns(prev => prev.filter(x => x !== key));
    };

    const applyColumnModal = () => {
        const normalized = POST_COLUMN_DEFS
            .filter(c => c.locked || draftPostColumns.includes(c.key))
            .map(c => c.key);
        setVisiblePostColumns(normalized);
        setColumnModalOpen(false);
    };

    const groupedColumnOptions = (['content', 'performance', 'engagement', 'video', 'money'] as PostColumnDef['group'][]).map(group => ({
        group,
        label: ({ content: 'Chi tiết về nội dung', performance: 'Hiệu quả', engagement: 'Lượt tương tác', video: 'Video', money: 'Kiếm tiền' } as Record<string, string>)[group],
        items: POST_COLUMN_DEFS.filter(c =>
            c.group === group &&
            (!columnSearch || c.label.toLowerCase().includes(columnSearch.toLowerCase()))
        ),
    }));

    const selectedColumnDefs = POST_COLUMN_DEFS.filter(c => c.locked || draftPostColumns.includes(c.key));

    return (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4">
            <div className="w-full sm:max-w-5xl h-[90vh] sm:h-auto sm:max-h-[86vh] bg-white rounded-t-2xl sm:rounded-md shadow-2xl overflow-hidden flex flex-col">
                <div className="px-4 sm:px-5 py-4 border-b border-gray-200 flex items-center justify-between shrink-0">
                    <h3 className="text-base sm:text-lg font-bold text-gray-900">Tùy chỉnh cột</h3>
                    <button onClick={() => setColumnModalOpen(false)} className="p-1.5 rounded-md hover:bg-gray-100 text-gray-700" title="Đóng">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_380px] overflow-hidden">
                    <div className="p-5 overflow-auto">
                        <h4 className="font-semibold text-gray-900 mb-2">Hiển thị hoặc ẩn cột</h4>
                        <div className="relative mb-4">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
                            <input value={columnSearch} onChange={e => setColumnSearch(e.target.value)}
                                placeholder="Tìm kiếm"
                                className="w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" />
                        </div>
                        <div className="space-y-3">
                            {groupedColumnOptions.map(group => (
                                <div key={group.group} className="border-b border-gray-200 pb-3 last:border-b-0">
                                    <label className="flex items-center gap-3 text-sm font-semibold text-gray-700 mb-2">
                                        <input type="checkbox"
                                            checked={group.items.every(item => draftPostColumns.includes(item.key) || item.locked)}
                                            onChange={() => {
                                                const keys = group.items.filter(item => !item.locked).map(item => item.key);
                                                const allOn = keys.every(key => draftPostColumns.includes(key));
                                                setDraftPostColumns(prev => allOn ? prev.filter(key => !keys.includes(key)) : Array.from(new Set([...prev, ...keys])));
                                            }}
                                            className="w-5 h-5 rounded accent-blue-600" />
                                        {group.label}
                                    </label>
                                    <div className="space-y-1 pl-4">
                                        {group.items.map(item => (
                                            <label key={item.key} className={`flex items-center gap-3 py-1.5 text-sm ${item.locked ? 'text-gray-400' : 'text-gray-800'}`}>
                                                <input type="checkbox"
                                                    checked={item.locked || draftPostColumns.includes(item.key)}
                                                    disabled={item.locked}
                                                    onChange={() => toggleDraftColumn(item.key)}
                                                    className="w-5 h-5 rounded accent-blue-600 disabled:opacity-60" />
                                                <span>{item.label}</span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="bg-gradient-to-br from-[#fff8f8] via-[#f1f5ff] to-[#eaf8fb] p-5 overflow-auto border-l border-gray-100">
                        <h4 className="font-bold text-gray-950 mb-4">Sắp xếp lại các cột</h4>
                        <div className="border-t border-gray-200 pt-3 space-y-1">
                            {selectedColumnDefs.map(item => (
                                <div key={item.key} className={`h-11 flex items-center gap-3 px-1 text-sm ${item.locked ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>
                                    <GripVertical className={`w-4 h-4 ${item.locked ? 'text-transparent' : 'text-gray-700'}`} />
                                    <span className="flex-1">{item.label}</span>
                                    {!item.locked && (
                                        <button onClick={() => removeDraftColumn(item.key)} className="p-1 rounded hover:bg-white/70" title="Ẩn cột">
                                            <X className="w-5 h-5 text-gray-900" />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="px-5 py-4 border-t border-gray-200 flex justify-end gap-2">
                    <button onClick={() => setColumnModalOpen(false)} className="px-5 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50">Hủy</button>
                    <button onClick={applyColumnModal} className="px-5 py-2 bg-blue-600 text-white rounded-md font-semibold hover:bg-blue-700">Áp dụng</button>
                </div>
            </div>
        </div>
    );
}
