import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import { FB_ICON, IG_ICON } from './constants';
import type { SocialAccount } from './types';

type AccountStatus = 'connected' | 'disconnected' | 'syncing';

interface UnifiedAccountSelectorProps {
    accounts: SocialAccount[];
    selectedAccountIds: string[];
    onApply: (accountIds: string[]) => void;
    tokenAlerts?: { id: string; accountName: string; platform: number }[];
    syncing?: boolean;
    disabled?: boolean;
    compact?: boolean;
}

const STATUS_META: Record<AccountStatus, { label: string; className: string; dot: string; icon: string }> = {
    connected: {
        label: 'Connected',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-100',
        dot: 'bg-emerald-500',
        icon: 'fa-solid fa-circle-check',
    },
    disconnected: {
        label: 'Disconnected',
        className: 'bg-rose-50 text-rose-700 border-rose-100',
        dot: 'bg-rose-500',
        icon: 'fa-solid fa-circle-exclamation',
    },
    syncing: {
        label: 'Syncing',
        className: 'bg-blue-50 text-blue-700 border-blue-100',
        dot: 'bg-blue-500 animate-pulse',
        icon: 'fa-solid fa-rotate',
    },
};

function accountInitial(account: SocialAccount) {
    return account.accountName?.trim().charAt(0).toUpperCase() || (account.platform === 3 ? 'I' : 'F');
}

function getAccountStatus(
    account: SocialAccount,
    tokenAlerts: UnifiedAccountSelectorProps['tokenAlerts'],
    syncing?: boolean,
): AccountStatus {
    if (tokenAlerts?.some(t => t.id === account.id)) return 'disconnected';
    if (syncing) return 'syncing';
    return 'connected';
}

function platformName(platform: number) {
    if (platform === 1) return 'Facebook';
    if (platform === 3) return 'Instagram';
    if (platform === 4) return 'TikTok';
    return 'Social';
}

function PlatformBadge({ platform }: { platform: number }) {
    if (platform === 4) {
        return (
            <span className="absolute -bottom-1 -right-1 h-[18px] w-[18px] rounded-full bg-white border border-white shadow-sm flex items-center justify-center">
                <i className="fa-brands fa-tiktok text-[10px] text-slate-950" aria-hidden="true" />
            </span>
        );
    }

    return (
        <span className="absolute -bottom-1 -right-1 h-[18px] w-[18px] rounded-full bg-white border border-white shadow-sm flex items-center justify-center">
            {platform === 3 ? IG_ICON : FB_ICON}
        </span>
    );
}

function AccountAvatar({ account, size = 'md' }: { account: SocialAccount; size?: 'sm' | 'md' }) {
    const sizeClass = size === 'sm' ? 'w-7 h-7 text-[10px]' : 'w-9 h-9 text-xs';
    const fallbackClass = account.platform === 3
        ? 'bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888]'
        : account.platform === 4
            ? 'bg-slate-950'
            : 'bg-[#1877F2]';

    return (
        <span className="relative inline-flex shrink-0">
            {account.avatarUrl ? (
                <img src={account.avatarUrl} alt="" className={`${sizeClass} rounded-full object-cover border border-white shadow-sm`} />
            ) : (
                <span className={`${sizeClass} ${fallbackClass} rounded-full text-white font-bold flex items-center justify-center border border-white shadow-sm`}>
                    {accountInitial(account)}
                </span>
            )}
            {size !== 'sm' && <PlatformBadge platform={account.platform} />}
        </span>
    );
}

export function UnifiedAccountSelector({
    accounts,
    selectedAccountIds,
    onApply,
    tokenAlerts = [],
    syncing,
    disabled,
    compact,
}: UnifiedAccountSelectorProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [draftIds, setDraftIds] = useState<string[]>(selectedAccountIds);
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) setDraftIds(selectedAccountIds);
    }, [open, selectedAccountIds]);

    useEffect(() => {
        const onPointerDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown);
        return () => document.removeEventListener('pointerdown', onPointerDown);
    }, []);

    const selectedAccounts = useMemo(
        () => selectedAccountIds
            .map(id => accounts.find(account => account.id === id))
            .filter(Boolean) as SocialAccount[],
        [accounts, selectedAccountIds],
    );

    const filteredAccounts = useMemo(() => {
        const normalized = query.trim().toLowerCase();
        if (!normalized) return accounts;
        return accounts.filter(account =>
            account.accountName.toLowerCase().includes(normalized)
            || account.accountIdentifier.toLowerCase().includes(normalized)
            || platformName(account.platform).toLowerCase().includes(normalized),
        );
    }, [accounts, query]);

    const toggleAccount = (accountId: string) => {
        setDraftIds(current =>
            current.includes(accountId)
                ? current.filter(id => id !== accountId)
                : [...current, accountId],
        );
    };

    const applySelection = () => {
        onApply(draftIds);
        setOpen(false);
    };

    const cancelSelection = () => {
        setDraftIds(selectedAccountIds);
        setQuery('');
        setOpen(false);
    };

    const triggerLabel = selectedAccounts.length === 0
        ? 'Tất cả trang'
        : selectedAccounts.length === 1
            ? selectedAccounts[0].accountName
            : `${selectedAccounts.length} tài khoản`;

    return (
        <div ref={rootRef} className="relative [font-family:Inter,ui-sans-serif,system-ui,sans-serif]">
            <button
                type="button"
                disabled={disabled || accounts.length === 0}
                onClick={() => setOpen(value => !value)}
                className={`group inline-flex max-w-full items-center gap-2 rounded-full border bg-white text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 ${
                    compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
                } ${open || selectedAccounts.length === 0 ? 'border-[#d0d7e2]' : 'border-blue-200'}`}
            >
                <span className="flex -space-x-2 shrink-0">
                    {selectedAccounts.length === 0 ? (
                        <span className="w-7 h-7 rounded-full bg-[#1c4587] text-white flex items-center justify-center border border-white shadow-sm">
                            <i className="fa-solid fa-globe text-[12px]" aria-hidden="true" />
                        </span>
                    ) : selectedAccounts.slice(0, 3).map(account => (
                        <AccountAvatar key={account.id} account={account} size="sm" />
                    ))}
                </span>
                <span className="min-w-0 truncate">{triggerLabel}</span>
                {selectedAccounts.length > 1 && (
                    <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                        {selectedAccounts.length}
                    </span>
                )}
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
            </button>

            {open && (
                <div className="absolute left-0 top-full z-40 mt-2 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
                    <div className="border-b border-slate-100 px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-950">Chọn tài khoản</p>
                                <p className="mt-0.5 text-xs text-slate-500">{draftIds.length || 'Tất cả'} đang được chọn</p>
                            </div>
                            <button type="button" onClick={cancelSelection} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="relative mt-3">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                value={query}
                                onChange={event => setQuery(event.target.value)}
                                placeholder="Tìm Facebook hoặc Instagram..."
                                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none transition focus:border-blue-300 focus:bg-white focus:ring-4 focus:ring-blue-100"
                            />
                        </div>
                    </div>

                    <div className="max-h-[320px] overflow-y-auto p-2">
                        <button
                            type="button"
                            onClick={() => setDraftIds([])}
                            className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                                draftIds.length === 0 ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                            <span className="flex h-5 w-5 items-center justify-center rounded-md border border-blue-200 bg-white text-blue-700">
                                {draftIds.length === 0 && <i className="fa-solid fa-check text-[11px]" aria-hidden="true" />}
                            </span>
                            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1c4587] text-white">
                                <i className="fa-solid fa-globe text-sm" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold">Tất cả trang</span>
                                <span className="block text-xs text-slate-500">Facebook và Instagram</span>
                            </span>
                        </button>

                        {filteredAccounts.map(account => {
                            const checked = draftIds.includes(account.id);
                            const status = getAccountStatus(account, tokenAlerts, syncing);
                            const meta = STATUS_META[status];
                            return (
                                <button
                                    key={account.id}
                                    type="button"
                                    onClick={() => toggleAccount(account.id)}
                                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                                        checked ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                                    }`}
                                >
                                    <span className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                                        checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-transparent'
                                    }`}>
                                        <i className="fa-solid fa-check text-[11px]" aria-hidden="true" />
                                    </span>
                                    <AccountAvatar account={account} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-semibold text-slate-900">{account.accountName}</span>
                                        <span className="block truncate text-xs text-slate-500">
                                            {platformName(account.platform)} · {account.accountIdentifier}
                                        </span>
                                    </span>
                                    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold ${meta.className}`}>
                                        {status === 'syncing' ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />}
                                        <i className={`${meta.icon} hidden sm:inline`} aria-hidden="true" />
                                        {meta.label}
                                    </span>
                                </button>
                            );
                        })}

                        {filteredAccounts.length === 0 && (
                            <div className="px-4 py-10 text-center text-sm text-slate-500">Không tìm thấy tài khoản phù hợp.</div>
                        )}
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3">
                        <button type="button" onClick={cancelSelection} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
                            Hủy
                        </button>
                        <button type="button" onClick={applySelection} className="rounded-xl bg-[#1c4587] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#17386d]">
                            Áp dụng
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
