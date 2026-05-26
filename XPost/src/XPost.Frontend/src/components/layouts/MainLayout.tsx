import { useState, useEffect, useCallback, useMemo } from 'react';
import { NavLink, useLocation, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { LogOut, User, ShieldCheck, FileText, BellRing } from 'lucide-react';
import api, { setLoggingOut } from '../../lib/axios';
import { syncReportingTimezoneFromGeo, REPORTING_TZ_UPDATED_EVENT } from '../../lib/userTimezone';

const NOTIF_SEEN_KEY = 'xpost_notifications_seen';

type NotificationFeedItem = {
    kind: string;
    id: string;
    atUtc: string;
    title: string;
    detail: string;
    status?: string | null;
    reportScheduleId?: string | null;
    alertId?: string | null;
    emailSent?: boolean | null;
};

function notifKey(item: NotificationFeedItem) {
    return `${item.kind}:${item.id}`;
}

function loadSeenKeys(): Set<string> {
    try {
        const raw = localStorage.getItem(NOTIF_SEEN_KEY);
        if (!raw) return new Set();
        const arr = JSON.parse(raw) as unknown;
        if (!Array.isArray(arr)) return new Set();
        return new Set(arr.filter((x): x is string => typeof x === 'string'));
    } catch {
        return new Set();
    }
}

function saveSeenKeys(set: Set<string>) {
    localStorage.setItem(NOTIF_SEEN_KEY, JSON.stringify([...set]));
}

/**
 * Icons as Inline SVGs for consistent look without extra dependencies
 */
const Icons = {
    Dashboard: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect width="7" height="9" x="3" y="3" rx="1" /><rect width="7" height="5" x="14" y="3" rx="1" /><rect width="7" height="9" x="14" y="12" rx="1" /><rect width="7" height="5" x="3" y="16" rx="1" /></svg>
    ),
    Posts: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" /><polyline points="14 2 14 8 20 8" /></svg>
    ),
    Calendar: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="4" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
    ),
    Platforms: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="14" x="2" y="3" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></svg>
    ),
    Media: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" /></svg>
    ),
    Keywords: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L21 2m-11 11l-2 2m11-11l-2 2" /></svg>
    ),
    Analytics: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-3 3" /></svg>
    ),
    Users: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
    ),
    Settings: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>
    ),
    Search: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-gray-400"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
    ),
    Bell: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
    ),
    Menu: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><line x1="4" x2="20" y1="12" y2="12" /><line x1="4" x2="20" y1="6" y2="6" /><line x1="4" x2="20" y1="18" y2="18" /></svg>
    ),
    ChevronRight: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6" /></svg>
    ),
    ChevronDown: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
    ),
    Dot: () => (
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="3" /></svg>
    ),
};

const menuItems = [
    { name: 'Dashboard', path: '/dashboard', icon: Icons.Dashboard },
    { name: 'Keywords AI', path: '/keywords', icon: Icons.Keywords },
    { name: 'Posts', path: '/posts', icon: Icons.Posts },
    { name: 'Categories', path: '/categories', icon: Icons.Menu },
    { name: 'Calendar', path: '/calendar', icon: Icons.Calendar },
    { name: 'Platforms', path: '/platforms', icon: Icons.Platforms },
    { name: 'Media Library', path: '/media', icon: Icons.Media },
    { name: 'Analytics', path: '/analytics', icon: Icons.Analytics },
    { name: 'Users', path: '/users', icon: Icons.Users },
    { name: 'Company', path: '/settings/company', icon: Icons.Settings },
    { name: 'System Tenants', path: '/admin/tenants', icon: Icons.Settings },
];

const marketingMenuItems = [
    { name: 'Marketing', path: '/marketing/dashboard', icon: Icons.Analytics },
    { name: 'Google Connect', path: '/marketing/connect', icon: Icons.Platforms },
    { name: 'Reports', path: '/marketing/reports', icon: Icons.Posts },
    { name: 'Alerts', path: '/marketing/alerts', icon: Icons.Bell },
    { name: 'Audit Log', path: '/marketing/audit-log', icon: Icons.Keywords },
];

const gscNavSections = [
    {
        section: null,
        items: [
            {
                key: 'overview', label: 'Tổng quan',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M2 11a1 1 0 011-1h2a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1v-5zm6-4a1 1 0 011-1h2a1 1 0 011 1v9a1 1 0 01-1 1H9a1 1 0 01-1-1V7zm6-3a1 1 0 011-1h2a1 1 0 011 1v12a1 1 0 01-1 1h-2a1 1 0 01-1-1V4z" />
                    </svg>
                ),
            },
        ],
    },
    {
        section: 'Hiệu suất',
        items: [
            {
                key: 'queries', label: 'Kết quả tìm kiếm',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'pages', label: 'Trang hàng đầu',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'brand', label: 'Brand vs Non-Brand',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
                        <path fillRule="evenodd" d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 100 2h.01a1 1 0 100-2H7zm3 0a1 1 0 100 2h3a1 1 0 100-2h-3z" clipRule="evenodd" />
                    </svg>
                ),
            },
        ],
    },
    {
        section: 'Lập chỉ mục',
        items: [
            {
                key: 'indexing', label: 'Trang',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
                    </svg>
                ),
            },
        ],
    },
    {
        section: 'Nâng cao',
        items: [
            {
                key: 'insights', label: 'SEO Insights',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M11 3a1 1 0 10-2 0v1a1 1 0 102 0V3zM15.657 5.757a1 1 0 00-1.414-1.414l-.707.707a1 1 0 001.414 1.414l.707-.707zM18 10a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM5.05 6.464A1 1 0 106.464 5.05l-.707-.707a1 1 0 00-1.414 1.414l.707.707zM5 10a1 1 0 01-1 1H3a1 1 0 110-2h1a1 1 0 011 1zM8 16v-1h4v1a2 2 0 11-4 0zM12 14c.015-.995.289-1.96.8-2.8A5 5 0 005.2 11.2a5.002 5.002 0 006 2.8c.511.84.785 1.805.8 2.8z" />
                    </svg>
                ),
            },
            {
                key: 'decay', label: 'Suy giảm nội dung',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M12 7a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0V8.414l-4.293 4.293a1 1 0 01-1.414 0L8 10.414l-4.293 4.293a1 1 0 01-1.414-1.414l5-5a1 1 0 011.414 0L11 10.586 14.586 7H12z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'cannibalization', label: 'Cannibalization',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM14 11a1 1 0 011 1v1h1a1 1 0 110 2h-1v1a1 1 0 11-2 0v-1h-1a1 1 0 110-2h1v-1a1 1 0 011-1z" />
                    </svg>
                ),
            },
            {
                key: 'ai', label: '✦ AI Insights',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M6.672 1.911a1 1 0 10-1.932.518l.259.966a1 1 0 001.932-.518l-.26-.966zM2.429 4.74a1 1 0 10-.517 1.932l.966.259a1 1 0 00.517-1.932l-.966-.26zm8.814-.569a1 1 0 00-1.415-1.414l-.707.707a1 1 0 101.415 1.415l.707-.708zm-7.071 7.072l.707-.707A1 1 0 003.465 9.12l-.708.707a1 1 0 101.415 1.415zm3.2-5.171a1 1 0 00-1.3 1.3l4 10a1 1 0 001.823.075l1.38-2.759 3.018 3.02a1 1 0 001.414-1.415l-3.019-3.02 2.76-1.379a1 1 0 00-.076-1.822l-10-4z" clipRule="evenodd" />
                    </svg>
                ),
            },
        ],
    },
];

const ga4NavSections = [
    {
        section: null,
        items: [
            {
                key: 'overview', label: 'Tổng quan',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M2 11a1 1 0 011-1h2a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1v-5zm6-4a1 1 0 011-1h2a1 1 0 011 1v9a1 1 0 01-1 1H9a1 1 0 01-1-1V7zm6-3a1 1 0 011-1h2a1 1 0 011 1v12a1 1 0 01-1 1h-2a1 1 0 01-1-1V4z" />
                    </svg>
                ),
            },
            {
                key: 'realtime', label: '🔴 Thời gian thực',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" />
                    </svg>
                ),
            },
        ],
    },
    {
        section: 'Lưu lượng',
        items: [
            {
                key: 'pages', label: 'Top trang',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'landing_pages', label: 'Trang đích',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z" />
                    </svg>
                ),
            },
            {
                key: 'sources', label: 'Nguồn / Phương tiện',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M12.586 4.586a2 2 0 112.828 2.828l-3 3a2 2 0 01-2.828 0 1 1 0 00-1.414 1.414 4 4 0 005.656 0l3-3a4 4 0 00-5.656-5.656l-1.5 1.5a1 1 0 101.414 1.414l1.5-1.5zm-5 5a2 2 0 012.828 0 1 1 0 101.414-1.414 4 4 0 00-5.656 0l-3 3a4 4 0 105.656 5.656l1.5-1.5a1 1 0 10-1.414-1.414l-1.5 1.5a2 2 0 11-2.828-2.828l3-3z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'channels', label: 'Kênh thu hút',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                    </svg>
                ),
            },
            {
                key: 'campaigns', label: 'Chiến dịch',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                ),
            },
        ],
    },
    {
        section: 'Khán giả',
        items: [
            {
                key: 'new_returning', label: 'Mới & Quay lại',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M13 6a3 3 0 11-6 0 3 3 0 016 0zM18 8a2 2 0 11-4 0 2 2 0 014 0zM14 15a4 4 0 00-8 0v1h8v-1zM6 8a2 2 0 11-4 0 2 2 0 014 0zM16 18v-1a5.972 5.972 0 00-.75-2.906A3.005 3.005 0 0119 15v1h-3zM4.75 12.094A5.973 5.973 0 004 15v1H1v-1a3 3 0 013.75-2.906z" />
                    </svg>
                ),
            },
            {
                key: 'countries', label: 'Quốc gia',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM4.332 8.027a6.012 6.012 0 011.912-2.706C6.512 5.73 6.974 6 7.5 6A1.5 1.5 0 019 7.5V8a2 2 0 004 0 2 2 0 011.523-1.943A5.977 5.977 0 0116 10c0 .34-.028.675-.083 1H15a2 2 0 00-2 2v2.197A5.973 5.973 0 0110 16v-2a2 2 0 00-2-2 2 2 0 01-2-2 2 2 0 00-1.668-1.973z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'cities', label: 'Thành phố',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'devices', label: 'Thiết bị',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path d="M13 7H7v6h6V7z" />
                        <path fillRule="evenodd" d="M7 2a1 1 0 012 0v1h2V2a1 1 0 112 0v1h2a2 2 0 012 2v2h1a1 1 0 110 2h-1v2h1a1 1 0 110 2h-1v2a2 2 0 01-2 2h-2v1a1 1 0 11-2 0v-1H9v1a1 1 0 11-2 0v-1H5a2 2 0 01-2-2v-2H2a1 1 0 110-2h1V9H2a1 1 0 110-2h1V5a2 2 0 012-2h2V2zM5 5h10v10H5V5z" clipRule="evenodd" />
                    </svg>
                ),
            },
        ],
    },
    {
        section: 'Chuyển đổi',
        items: [
            {
                key: 'events', label: 'Sự kiện',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'conversions', label: 'Chuyển đổi',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M6.267 3.455a3.066 3.066 0 001.745-.723 3.066 3.066 0 013.976 0 3.066 3.066 0 001.745.723 3.066 3.066 0 012.812 2.812c.051.643.304 1.254.723 1.745a3.066 3.066 0 010 3.976 3.066 3.066 0 00-.723 1.745 3.066 3.066 0 01-2.812 2.812 3.066 3.066 0 00-1.745.723 3.066 3.066 0 01-3.976 0 3.066 3.066 0 00-1.745-.723 3.066 3.066 0 01-2.812-2.812 3.066 3.066 0 00-.723-1.745 3.066 3.066 0 010-3.976 3.066 3.066 0 00.723-1.745 3.066 3.066 0 012.812-2.812zm7.44 5.252a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'engagement', label: 'Tương tác',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" clipRule="evenodd" />
                    </svg>
                ),
            },
        ],
    },
    {
        section: 'Nâng cao',
        items: [
            {
                key: 'funnel', label: 'Phân tích Funnel',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M3 3a1 1 0 011-1h12a1 1 0 011 1v3a1 1 0 01-.293.707L12 11.414V15a1 1 0 01-.293.707l-2 2A1 1 0 018 17v-5.586L3.293 6.707A1 1 0 013 6V3z" clipRule="evenodd" />
                    </svg>
                ),
            },
            {
                key: 'ai', label: '✦ AI Insights',
                icon: (
                    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                        <path fillRule="evenodd" d="M6.672 1.911a1 1 0 10-1.932.518l.259.966a1 1 0 001.932-.518l-.26-.966zM2.429 4.74a1 1 0 10-.517 1.932l.966.259a1 1 0 00.517-1.932l-.966-.26zm8.814-.569a1 1 0 00-1.415-1.414l-.707.707a1 1 0 101.415 1.415l.707-.708zm-7.071 7.072l.707-.707A1 1 0 003.465 9.12l-.708.707a1 1 0 101.415 1.415zm3.2-5.171a1 1 0 00-1.3 1.3l4 10a1 1 0 001.823.075l1.38-2.759 3.018 3.02a1 1 0 001.414-1.415l-3.019-3.02 2.76-1.379a1 1 0 00-.076-1.822l-10-4z" clipRule="evenodd" />
                    </svg>
                ),
            },
        ],
    },
];

export default function MainLayout() {
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [isNotifOpen, setIsNotifOpen] = useState(false);
    const [notifications, setNotifications] = useState<NotificationFeedItem[]>([]);
    const [notificationsLoading, setNotificationsLoading] = useState(false);
    const [seenNotifKeys, setSeenNotifKeys] = useState<Set<string>>(() =>
        typeof window !== 'undefined' ? loadSeenKeys() : new Set()
    );
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const location = useLocation();
    const [searchParams] = useSearchParams();

    const isOnGsc = location.pathname === '/marketing/gsc';
    const isOnGa4 = location.pathname === '/marketing/ga4';
    const isOnSocial = location.pathname === '/social' || location.pathname === '/social/insights';
    const [isGscOpen, setIsGscOpen] = useState(isOnGsc);
    const [isGa4Open, setIsGa4Open] = useState(isOnGa4);
    const [isSocialOpen, setIsSocialOpen] = useState(isOnSocial);
    useEffect(() => { if (isOnGsc) setIsGscOpen(true); }, [isOnGsc]);
    useEffect(() => { if (isOnGa4) setIsGa4Open(true); }, [isOnGa4]);
    useEffect(() => { if (isOnSocial) setIsSocialOpen(true); }, [isOnSocial]);
    const activeGscTab = isOnGsc ? (searchParams.get('tab') ?? 'overview') : '';
    const activeGa4Tab = isOnGa4 ? (searchParams.get('tab') ?? 'overview') : '';
    const activeSocialTab = location.pathname === '/social/insights' ? 'insights' : isOnSocial ? (searchParams.get('tab') ?? 'posts') : '';
    const navigate = useNavigate();

    // Lấy thông tin user từ JWT để phần quyền Menu
    const getPayload = () => {
        const token = localStorage.getItem('token');
        if (!token) return null;
        try {
            return JSON.parse(atob(token.split('.')[1]));
        } catch {
            return null;
        }
    };
    
    const payload = getPayload();
    const role = payload ? (payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] || payload.role || '') : '';
    const email = payload ? (payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] || payload.email || 'User') : 'User';
    
    const filteredMenuItems = menuItems.filter(item => {
        if (item.name === 'System Tenants' && role !== 'SuperAdmin') return false;
        return true;
    });

    const handleLogout = (e: React.MouseEvent) => {
        e.stopPropagation();
        setLoggingOut();
        localStorage.removeItem('token');
        window.location.href = '/login';
    };

    /** Đồng bộ múi giờ theo exit IP:
     * - Lần đầu vào app
     * - Khi đổi tab / focus lại cửa sổ (sau khi bật VPN không cần F5)
     * - Khi browser báo đã có mạng lại
     * - Định kỳ 15 phút (VPN/proxy có thể đổi)
     */
    useEffect(() => {
        if (!localStorage.getItem('token')) return;

        const publish = () => {
            void syncReportingTimezoneFromGeo().then(() => {
                window.dispatchEvent(new Event(REPORTING_TZ_UPDATED_EVENT));
            });
        };

        publish();

        let debounceTimer: ReturnType<typeof setTimeout> | undefined;
        const scheduleRefresh = () => {
            if (debounceTimer) window.clearTimeout(debounceTimer);
            debounceTimer = window.setTimeout(() => {
                debounceTimer = undefined;
                publish();
            }, 800);
        };

        const onVisibility = () => {
            if (document.visibilityState === 'visible') scheduleRefresh();
        };

        window.addEventListener('focus', scheduleRefresh);
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('online', scheduleRefresh);

        const intervalId = window.setInterval(publish, 15 * 60 * 1000);

        return () => {
            if (debounceTimer) window.clearTimeout(debounceTimer);
            window.removeEventListener('focus', scheduleRefresh);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('online', scheduleRefresh);
            window.clearInterval(intervalId);
        };
    }, []);

    const fetchNotifications = useCallback(async () => {
        setNotificationsLoading(true);
        try {
            const res = await api.get<NotificationFeedItem[]>('/marketing/notifications-feed', { params: { limit: 40 } });
            setNotifications(Array.isArray(res.data) ? res.data : []);
        } catch {
            setNotifications([]);
        } finally {
            setNotificationsLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchNotifications();
        const interval = window.setInterval(fetchNotifications, 120_000);
        return () => clearInterval(interval);
    }, [fetchNotifications]);

    const hasUnreadNotifications = useMemo(() => notifications.some((n) => !seenNotifKeys.has(notifKey(n))), [notifications, seenNotifKeys]);

    const markNotifSeen = useCallback((keys: string[]) => {
        if (keys.length === 0) return;
        setSeenNotifKeys((prev) => {
            const next = new Set(prev);
            keys.forEach((k) => next.add(k));
            saveSeenKeys(next);
            return next;
        });
    }, []);

    const markAllNotificationsRead = useCallback(() => {
        markNotifSeen(notifications.map(notifKey));
    }, [notifications, markNotifSeen]);

    // Close profile / notification dropdowns when clicking outside
    useEffect(() => {
        const handleClickOutside = () => {
            setIsProfileOpen(false);
            setIsNotifOpen(false);
        };
        window.addEventListener('click', handleClickOutside);
        return () => window.removeEventListener('click', handleClickOutside);
    }, []);

    // Format breadcrumb from path
    const pathParts = location.pathname.split('/').filter(x => x);
    let lastPart = pathParts.length > 0 ? pathParts[pathParts.length - 1] : 'Dashboard';
    // If the last part is a GUID, use the preceding part (e.g., 'Edit Post' instead of '80dc...')
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lastPart) && pathParts.length > 1) {
        lastPart = `${pathParts[pathParts.length - 2]} ${pathParts[pathParts.length - 3] || 'Item'}`;
        // cleanup e.g. "edit posts" -> "Edit posts"
    }
    const pageTitle = lastPart.charAt(0).toUpperCase() + lastPart.slice(1);

    return (
        <div className="min-h-screen bg-[#FAFAFA] flex flex-col font-sans text-gray-900 selection:bg-blue-100 selection:text-blue-900">
            {/* 1. Header (Topbar) */}
            <header className="fixed top-0 left-0 right-0 h-16 bg-white/70 backdrop-blur-xl border-b border-gray-100 z-50 px-4 flex items-center justify-between">
                <div className="flex items-center gap-4">
                    {/* Mobile Menu Toggle */}
                    <button
                        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                        className="p-2 hover:bg-gray-100 rounded-lg lg:hidden"
                    >
                        <Icons.Menu />
                    </button>

                    {/* Logo */}
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-xl">X</div>
                        <span className="font-bold text-xl tracking-tight hidden sm:block">XPost</span>
                    </div>

                    {/* Desktop Search */}
                    <div className="hidden md:flex items-center bg-gray-100 px-3 py-1.5 rounded-full ml-8 w-64 border border-transparent focus-within:border-blue-300 focus-within:bg-white transition-all">
                        <Icons.Search />
                        <input
                            type="text"
                            placeholder="Search anything..."
                            className="bg-transparent border-none focus:ring-0 text-sm w-full ml-2 outline-none"
                        />
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {/* Notifications — scheduled reports sent + alert triggers */}
                    <div className="relative">
                        <button
                            type="button"
                            aria-expanded={isNotifOpen}
                            aria-haspopup="true"
                            onClick={(e) => {
                                e.stopPropagation();
                                setIsNotifOpen((v) => {
                                    const next = !v;
                                    if (next) void fetchNotifications();
                                    return next;
                                });
                                setIsProfileOpen(false);
                            }}
                            className="p-2 text-gray-500 hover:bg-gray-100 rounded-full relative transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
                        >
                            <Icons.Bell />
                            {hasUnreadNotifications && (
                                <span
                                    className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full border-2 border-white"
                                    aria-hidden
                                />
                            )}
                        </button>
                        {isNotifOpen && (
                            <div
                                role="dialog"
                                aria-label="Thông báo"
                                className="absolute top-full right-0 mt-2 w-[min(100vw-2rem,22rem)] sm:w-[min(96vw-2rem,24rem)] bg-white rounded-2xl shadow-xl border border-gray-100 py-3 animate-in fade-in slide-in-from-top-2 duration-200 z-50 overflow-hidden flex flex-col max-h-[min(85vh,24rem)]"
                                onClick={(e) => e.stopPropagation()}
                            >
                                <div className="px-4 pb-2 flex items-start justify-between gap-2 border-b border-gray-100 shrink-0">
                                    <div>
                                        <p className="text-sm font-bold text-gray-900">Thông báo</p>
                                        <p className="text-xs text-gray-500 mt-0.5">Báo cáo đã gửi và cảnh báo</p>
                                    </div>
                                    {notifications.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={markAllNotificationsRead}
                                            className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
                                        >
                                            Đánh dấu đã đọc
                                        </button>
                                    )}
                                </div>
                                <div className="flex-1 overflow-y-auto px-2 py-2">
                                    {notificationsLoading && notifications.length === 0 ? (
                                        <p className="text-sm text-gray-500 text-center py-8">Đang tải...</p>
                                    ) : notifications.length === 0 ? (
                                        <p className="text-sm text-gray-500 text-center py-8 px-4">Chưa có thông báo gần đây.</p>
                                    ) : (
                                        <ul className="space-y-1">
                                            {notifications.map((n) => {
                                                const key = notifKey(n);
                                                const unread = !seenNotifKeys.has(key);
                                                const at = new Date(n.atUtc);
                                                const subLine =
                                                    n.kind === 'alert' && typeof n.emailSent === 'boolean'
                                                        ? `${n.emailSent ? 'Đã gửi email' : 'Chưa gửi email'} · `
                                                        : '';
                                                return (
                                                    <li key={key}>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                markNotifSeen([key]);
                                                                setIsNotifOpen(false);
                                                                navigate(
                                                                    n.kind === 'report'
                                                                        ? '/marketing/reports'
                                                                        : '/marketing/alerts'
                                                                );
                                                            }}
                                                            className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors flex gap-3 ${
                                                                unread ? 'bg-blue-50/80 hover:bg-blue-50' : 'hover:bg-gray-50'
                                                            }`}
                                                        >
                                                            <div
                                                                className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${
                                                                    n.kind === 'report'
                                                                        ? 'bg-indigo-100 text-indigo-700'
                                                                        : 'bg-orange-100 text-orange-700'
                                                                }`}
                                                            >
                                                                {n.kind === 'report' ? (
                                                                    <FileText className="w-4 h-4" aria-hidden />
                                                                ) : (
                                                                    <BellRing className="w-4 h-4" aria-hidden />
                                                                )}
                                                            </div>
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-2">
                                                                    <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                                                                        {n.kind === 'report' ? 'Báo cáo' : 'Cảnh báo'}
                                                                    </span>
                                                                    {unread && (
                                                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                                                                    )}
                                                                </div>
                                                                <p className="text-sm font-semibold text-gray-900 truncate mt-0.5">
                                                                    {n.title}
                                                                </p>
                                                                <p className="text-xs text-gray-600 line-clamp-2 mt-0.5">{n.detail}</p>
                                                                <p className="text-[10px] text-gray-400 mt-1">
                                                                    {subLine}
                                                                    {at.toLocaleString('vi-VN', {
                                                                        day: '2-digit',
                                                                        month: '2-digit',
                                                                        year: 'numeric',
                                                                        hour: '2-digit',
                                                                        minute: '2-digit',
                                                                    })}
                                                                </p>
                                                            </div>
                                                        </button>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                </div>
                                <div className="border-t border-gray-100 px-3 py-2 shrink-0 bg-gray-50/80">
                                    <p className="text-[10px] text-gray-500 text-center">
                                        Dữ liệu 90 ngày gần nhất ·{' '}
                                        <button
                                            type="button"
                                            className="text-blue-600 hover:underline font-medium"
                                            onClick={() => {
                                                setIsNotifOpen(false);
                                                navigate('/marketing/reports');
                                            }}
                                        >
                                            Lịch báo cáo
                                        </button>
                                        {' · '}
                                        <button
                                            type="button"
                                            className="text-blue-600 hover:underline font-medium"
                                            onClick={() => {
                                                setIsNotifOpen(false);
                                                navigate('/marketing/alerts');
                                            }}
                                        >
                                            Nhận cảnh báo
                                        </button>
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* User Profile */}
                    <div className="relative">
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                setIsNotifOpen(false);
                                setIsProfileOpen(!isProfileOpen);
                            }}
                            className="flex items-center gap-2 p-1 pl-3 hover:bg-gray-100 rounded-full transition-colors"
                        >
                            <div className="text-right hidden sm:block">
                                <p className="text-sm font-semibold leading-none">{email.split('@')[0]}</p>
                                <p className="text-[10px] text-gray-500 mt-1 uppercase tracking-wider">{role || 'Vô Danh'}</p>
                            </div>
                            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold uppercase">
                                {email.charAt(0)}
                            </div>
                        </button>

                        {/* Profile Dropdown */}
                        {isProfileOpen && (
                            <div className="absolute top-full right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-gray-100 py-2 animate-in fade-in slide-in-from-top-2 duration-200 z-50">
                                <button onClick={(e) => { e.stopPropagation(); navigate('/profile'); setIsProfileOpen(false); }} className="w-full text-left flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 transition-colors">
                                    <User className="w-4 h-4" />
                                    Profile Settings
                                </button>
                                <button onClick={(e) => { e.stopPropagation(); navigate('/profile'); setIsProfileOpen(false); }} className="w-full text-left flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 transition-colors">
                                    <ShieldCheck className="w-4 h-4" />
                                    Account Security
                                </button>
                                <hr className="my-2 border-gray-100" />
                                <button
                                    onClick={handleLogout}
                                    className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                                >
                                    <LogOut className="w-4 h-4" />
                                    Logout
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            <div className="flex flex-1 pt-16">
                {/* 2. Left Sidebar Navigation */}
                <aside
                    className={`
            fixed inset-y-0 left-0 pt-16 bg-[#FAFAFA] border-r border-gray-100 transition-all duration-300 z-40
            ${isSidebarCollapsed ? 'w-20' : 'w-64'}
            ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
            lg:sticky lg:h-[calc(100vh-64px)]
          `}
                >
                    {/* Desktop Toggle Button */}
                    <button
                        onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                        className="absolute -right-3 top-4 w-6 h-6 bg-white border border-gray-200 rounded-full flex items-center justify-center text-gray-400 hover:text-blue-600 shadow-sm hidden lg:flex"
                    >
                        <div className={`transition-transform duration-300 ${isSidebarCollapsed ? '' : 'rotate-180'}`}>
                            <Icons.ChevronRight />
                        </div>
                    </button>

                    <nav className="p-4 flex flex-col gap-1 h-full overflow-y-auto custom-scrollbar">
                        {filteredMenuItems.map((item) => (
                            <NavLink
                                key={item.path}
                                to={item.path}
                                className={({ isActive }) => `
                  flex items-center gap-3 p-2.5 rounded-lg transition-all duration-200 group
                  ${isActive
                                        ? 'bg-white shadow-[0_2px_8px_rgba(0,0,0,0.04)] ring-1 ring-gray-100/80 text-gray-900 font-medium'
                                        : 'text-gray-500 hover:bg-black/5 hover:text-gray-900'}
                `}
                            >
                                {({ isActive }) => (
                                    <>
                                        <div className={`${isSidebarCollapsed ? 'mx-auto' : ''}`}>
                                            <item.icon />
                                        </div>
                                        {!isSidebarCollapsed && <span className="text-sm">{item.name}</span>}

                                        {isActive && !isSidebarCollapsed && (
                                            <div className="ml-auto w-1.5 h-1.5 bg-blue-600 rounded-full"></div>
                                        )}

                                        {/* Tooltip for collapsed mode */}
                                        {isSidebarCollapsed && (
                                            <div className="absolute left-full ml-4 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50">
                                                {item.name}
                                            </div>
                                        )}
                                    </>
                                )}
                            </NavLink>
                        ))}

                        {/* Social accordion */}
                        <div>
                            <button
                                onClick={() => isSidebarCollapsed ? navigate('/social') : setIsSocialOpen(o => !o)}
                                className={`w-full flex items-center gap-3 p-2.5 rounded-lg transition-all duration-200 group
                                    ${isOnSocial ? 'bg-white shadow-[0_2px_8px_rgba(0,0,0,0.04)] ring-1 ring-gray-100/80 text-gray-900 font-medium' : 'text-gray-500 hover:bg-black/5 hover:text-gray-900'}`}
                            >
                                <div className={`${isSidebarCollapsed ? 'mx-auto' : ''}`}>
                                    <Icons.Analytics />
                                </div>
                                {!isSidebarCollapsed && (
                                    <>
                                        <span className="text-sm flex-1 text-left">Social</span>
                                        <span className={`transition-transform duration-200 ${isSocialOpen ? 'rotate-0' : '-rotate-90'}`}>
                                            <Icons.ChevronDown />
                                        </span>
                                    </>
                                )}
                                {isSidebarCollapsed && (
                                    <div className="absolute left-full ml-4 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50">
                                        Social
                                    </div>
                                )}
                            </button>
                            {isSocialOpen && !isSidebarCollapsed && (
                                <div className="mt-1 flex flex-col">
                                    {[
                                        { key: 'posts', label: 'Nội dung', icon: (
                                            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path fillRule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" clipRule="evenodd" /></svg>
                                        )},
                                        { key: 'inbox', label: 'Hộp thư', icon: (
                                            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path fillRule="evenodd" d="M18 10c0 3.866-3.582 7-8 7a8.841 8.841 0 01-4.083-.98L2 17l1.338-3.123C2.493 12.767 2 11.434 2 10c0-3.866 3.582-7 8-7s8 3.134 8 7zM7 9H5v2h2V9zm8 0h-2v2h2V9zM9 9h2v2H9V9z" clipRule="evenodd" /></svg>
                                        )},
                                        { key: 'compose', label: 'Đăng bài', icon: (
                                            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" /></svg>
                                        )},
                                        { key: 'insights', label: 'Insights', icon: (
                                            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path d="M2 11a1 1 0 011-1h2a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1v-5zm6-4a1 1 0 011-1h2a1 1 0 011 1v9a1 1 0 01-1 1H9a1 1 0 01-1-1V7zm6-3a1 1 0 011-1h2a1 1 0 011 1v12a1 1 0 01-1 1h-2a1 1 0 01-1-1V4z" /></svg>
                                        )},
                                    ].map(sub => (
                                        <NavLink
                                            key={sub.key}
                                            to={sub.key === 'insights' ? '/social/insights' : `/social?tab=${sub.key}`}
                                            className={`flex items-center gap-2.5 mx-1 px-2.5 py-1.5 rounded-full text-[13px] transition-colors
                                                ${activeSocialTab === sub.key
                                                    ? 'bg-blue-50 text-blue-700 font-medium'
                                                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}`}
                                        >
                                            <span className={activeSocialTab === sub.key ? 'text-blue-600' : 'text-gray-400'}>
                                                {sub.icon}
                                            </span>
                                            {sub.label}
                                        </NavLink>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Marketing section */}
                        {!isSidebarCollapsed && (
                            <div className="mt-4 mb-1 px-2.5">
                                <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">Marketing</span>
                            </div>
                        )}
                        {isSidebarCollapsed && <div className="my-2 border-t border-gray-200" />}
                        {marketingMenuItems.map((item) => (
                            <NavLink
                                key={item.path}
                                to={item.path}
                                className={({ isActive }) => `
                  flex items-center gap-3 p-2.5 rounded-lg transition-all duration-200 group
                  ${isActive
                                        ? 'bg-white shadow-[0_2px_8px_rgba(0,0,0,0.04)] ring-1 ring-gray-100/80 text-gray-900 font-medium'
                                        : 'text-gray-500 hover:bg-black/5 hover:text-gray-900'}
                `}
                            >
                                {({ isActive }) => (
                                    <>
                                        <div className={`${isSidebarCollapsed ? 'mx-auto' : ''}`}>
                                            <item.icon />
                                        </div>
                                        {!isSidebarCollapsed && <span className="text-sm">{item.name}</span>}
                                        {isActive && !isSidebarCollapsed && (
                                            <div className="ml-auto w-1.5 h-1.5 bg-orange-500 rounded-full"></div>
                                        )}
                                        {isSidebarCollapsed && (
                                            <div className="absolute left-full ml-4 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50">
                                                {item.name}
                                            </div>
                                        )}
                                    </>
                                )}
                            </NavLink>
                        ))}

                        {/* Analytics 4 folder */}
                        <div>
                            <button
                                onClick={() => isSidebarCollapsed ? undefined : setIsGa4Open(o => !o)}
                                className={`w-full flex items-center gap-3 p-2.5 rounded-lg transition-all duration-200 group
                                    ${isOnGa4 ? 'bg-white shadow-[0_2px_8px_rgba(0,0,0,0.04)] ring-1 ring-gray-100/80 text-gray-900 font-medium' : 'text-gray-500 hover:bg-black/5 hover:text-gray-900'}`}
                            >
                                <div className={`${isSidebarCollapsed ? 'mx-auto' : ''}`}>
                                    <Icons.Dashboard />
                                </div>
                                {!isSidebarCollapsed && (
                                    <>
                                        <span className="text-sm flex-1 text-left">Analytics 4</span>
                                        <span className={`transition-transform duration-200 ${isGa4Open ? 'rotate-0' : '-rotate-90'}`}>
                                            <Icons.ChevronDown />
                                        </span>
                                    </>
                                )}
                                {isSidebarCollapsed && (
                                    <div className="absolute left-full ml-4 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50">
                                        Analytics 4
                                    </div>
                                )}
                            </button>
                            {isGa4Open && !isSidebarCollapsed && (
                                <div className="mt-1 flex flex-col">
                                    {ga4NavSections.map((sec, si) => (
                                        <div key={si} className={si > 0 ? 'mt-2' : ''}>
                                            {sec.section && (
                                                <div className="px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400 select-none">
                                                    {sec.section}
                                                </div>
                                            )}
                                            {sec.items.map(sub => (
                                                <NavLink
                                                    key={sub.key}
                                                    to={`/marketing/ga4?tab=${sub.key}`}
                                                    className={`flex items-center gap-2.5 mx-1 px-2.5 py-1.5 rounded-full text-[13px] transition-colors
                                                        ${activeGa4Tab === sub.key
                                                            ? 'bg-[#ceead6] text-[#137333] font-medium'
                                                            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}`}
                                                >
                                                    <span className={activeGa4Tab === sub.key ? 'text-[#137333]' : 'text-gray-400'}>
                                                        {sub.icon}
                                                    </span>
                                                    {sub.label}
                                                </NavLink>
                                            ))}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Search Console folder */}
                        <div>
                            <button
                                onClick={() => isSidebarCollapsed ? undefined : setIsGscOpen(o => !o)}
                                className={`w-full flex items-center gap-3 p-2.5 rounded-lg transition-all duration-200 group
                                    ${isOnGsc ? 'bg-white shadow-[0_2px_8px_rgba(0,0,0,0.04)] ring-1 ring-gray-100/80 text-gray-900 font-medium' : 'text-gray-500 hover:bg-black/5 hover:text-gray-900'}`}
                            >
                                <div className={`${isSidebarCollapsed ? 'mx-auto' : ''}`}>
                                    <Icons.Keywords />
                                </div>
                                {!isSidebarCollapsed && (
                                    <>
                                        <span className="text-sm flex-1 text-left">Search Console</span>
                                        <span className={`transition-transform duration-200 ${isGscOpen ? 'rotate-0' : '-rotate-90'}`}>
                                            <Icons.ChevronDown />
                                        </span>
                                    </>
                                )}
                                {isSidebarCollapsed && (
                                    <div className="absolute left-full ml-4 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50">
                                        Search Console
                                    </div>
                                )}
                            </button>

                            {/* Sub-items — Google-style structured sidebar */}
                            {isGscOpen && !isSidebarCollapsed && (
                                <div className="mt-1 flex flex-col">
                                    {gscNavSections.map((sec, si) => (
                                        <div key={si} className={si > 0 ? 'mt-2' : ''}>
                                            {sec.section && (
                                                <div className="px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400 select-none">
                                                    {sec.section}
                                                </div>
                                            )}
                                            {sec.items.map(sub => (
                                                <NavLink
                                                    key={sub.key}
                                                    to={`/marketing/gsc?tab=${sub.key}`}
                                                    className={`flex items-center gap-2.5 mx-1 px-2.5 py-1.5 rounded-full text-[13px] transition-colors
                                                        ${activeGscTab === sub.key
                                                            ? 'bg-[#d2e3fc] text-[#1558d6] font-medium'
                                                            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}`}
                                                >
                                                    <span className={activeGscTab === sub.key ? 'text-[#1558d6]' : 'text-gray-400'}>
                                                        {sub.icon}
                                                    </span>
                                                    {sub.label}
                                                </NavLink>
                                            ))}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </nav>
                </aside>

                {/* 3. Main Content Area */}
                <main className={`flex-1 flex flex-col min-w-0 ${isOnSocial ? 'p-0' : 'p-4 md:p-8'}`}>
                    <div className={isOnSocial ? 'flex-1 flex flex-col w-full' : 'max-w-6xl w-full mx-auto'}>
                        {/* Breadcrumb + Page Header — hidden on pages that render their own header */}
                        {!isOnGsc && !isOnGa4 && !isOnSocial && location.pathname !== '/social/insights' && (
                            <>
                                <nav className="flex items-center gap-2 text-xs text-gray-400 mb-2">
                                    <a href="/" className="hover:text-blue-600">Home</a>
                                    <Icons.ChevronRight />
                                    <span className="text-gray-600">{pageTitle}</span>
                                </nav>

                                <header className="mb-6">
                                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900">{pageTitle}</h1>
                                    <p className="text-sm text-gray-500 mt-1">Manage your system activity and insights.</p>
                                </header>
                            </>
                        )}

                        {/* Dynamic Content */}
                        <div className={isOnSocial ? 'flex-1 flex flex-col' : 'min-h-[400px]'}>
                            <Outlet /> {/* Renders the child route components */}
                        </div>
                    </div>

                    {/* 4. Footer — hidden on social page to avoid extra scroll space */}
                    <footer className={`mt-auto pt-12 pb-6 border-t border-gray-100 ${isOnSocial ? 'hidden' : ''}`}>
                        <div className="text-center">
                            <p className="text-xs text-gray-400">
                                &copy; {new Date().getFullYear()} <span className="font-semibold text-gray-600">XPost System</span>. All rights reserved.
                            </p>
                            <div className="flex items-center justify-center gap-4 mt-2">
                                <span className="px-2 py-0.5 bg-gray-100 text-gray-500 rounded text-[10px] uppercase font-bold tracking-widest">Version 1.0.0-beta</span>
                                <div className="flex items-center gap-1 text-[10px] text-gray-300">
                                    <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span>
                                    System Online
                                </div>
                            </div>
                        </div>
                    </footer>
                </main>
            </div>

            {/* Mobile Overlay */}
            {isMobileMenuOpen && (
                <div
                    className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm z-30 lg:hidden"
                    onClick={() => setIsMobileMenuOpen(false)}
                ></div>
            )}

            <style dangerouslySetInnerHTML={{
                __html: `
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #E5E7EB; border-radius: 20px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #D1D5DB; }
      `}} />
        </div>
    );
}
