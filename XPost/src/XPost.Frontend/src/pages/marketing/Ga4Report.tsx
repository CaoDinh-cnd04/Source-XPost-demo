import { useMemo, useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import {
  getLocalDateBounds,
  getReportingTimezone,
  REPORTING_TZ_UPDATED_EVENT,
  latestAnalyticsDateYmd,
  getUtcOffsetLabel,
} from '../../lib/userTimezone';

interface Property {
  id: string;
  propertyName: string;
  accountName: string;
  lastSyncedAtUtc: string | null;
  lastSyncErrorAtUtc?: string | null;
  lastSyncErrorMessage?: string | null;
}
interface DailyRow {
  date: string;
  sessions: number;
  users: number;
  pageViews: number;
  conversions: number;
  engagedSessions?: number;
  engagementRate?: number;
  bounceRate: number;
}
interface PageRow { pagePath: string; pageViews: number; sessions: number; users: number; conversions: number; avgSessionDuration: number; bounceRate: number; }
interface SourceRow { source: string; medium: string; sessions: number; conversions: number; }
interface ChannelRow { channel: string; sessions: number; conversions: number; }
interface CountryRow { country: string; sessions: number; conversions: number; }
interface CityRow { city: string; sessions: number; conversions: number; }
interface DeviceRow { device: string; sessions: number; conversions: number; }
interface EventRow { eventName: string; eventCount: number; keyEvents: number; }
interface CampaignRow { campaign: string; sessions: number; conversions: number; }
interface Summary {
  totalSessions: number;
  totalUsers: number;
  totalNewUsers?: number;
  totalPageViews: number;
  totalConversions: number;
  totalEngagedSessions?: number;
  avgEngagementRate?: number;
  sessionConversionRate: number;
  avgBounceRate: number;
  sessionsChangePct: number;
  newUsersChangePct?: number;
  conversionsChangePct: number;
  engagedSessionsChangePct?: number;
  engagementRateChangePct?: number;
  lastSyncedAtUtc?: string | null;
  lastSyncErrorAtUtc?: string | null;
  lastSyncErrorMessage?: string | null;
  previousPeriodStart?: string;
  previousPeriodEnd?: string;
  daily: DailyRow[];
  previousDaily?: DailyRow[];
  topPages: PageRow[];
  topSources: SourceRow[];
  topChannels?: ChannelRow[];
  topCountries?: CountryRow[];
  topCities?: CityRow[];
  topDevices?: DeviceRow[];
  topEvents?: EventRow[];
  topCampaigns?: CampaignRow[];
}

const fmtNum = (n: number) => n.toLocaleString();
const fmtDur = (s: number) => `${Math.floor(s / 60)}m ${Math.floor(s % 60)}s`;
const fmtPct1 = (x: number) => `${(x * 100).toFixed(1)}%`;

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const body = [headers.join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

type SortDir = 'asc' | 'desc';

function AreaChart({
  days,
  prev,
  getVal,
  color,
  title,
  total,
  changePct,
  showPrev,
  uid,
}: {
  days: DailyRow[];
  prev: DailyRow[];
  getVal: (d: DailyRow) => number;
  color: { stroke: string; fill: string; fillPrev: string; };
  title: string;
  total?: string;
  changePct?: number;
  showPrev: boolean;
  uid: string;
}) {
  const n = days.length;
  if (n === 0) return null;
  const pre = prev.slice(0, n);
  const max = Math.max(1, ...days.map(getVal), ...(showPrev ? pre.map(getVal) : []));
  const w = 400; const h = 120; const padX = 4; const padY = 8;
  const innerW = w - 2 * padX; const innerH = h - padY;
  const xAt = (i: number) => padX + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const yAt = (v: number) => padY + innerH - (v / max) * innerH;
  const linePath = (series: DailyRow[]) =>
    series.map((row, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(getVal(row)).toFixed(1)}`).join(' ');
  const areaPath = (series: DailyRow[]) => {
    const line = linePath(series);
    const last = xAt(series.length - 1);
    const first = xAt(0);
    const bottom = padY + innerH;
    return `${line} L ${last.toFixed(1)} ${bottom} L ${first.toFixed(1)} ${bottom} Z`;
  };
  const gradId = `g-${uid}`;
  const gradPrevId = `gp-${uid}`;
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">{title}</p>
          {total && <p className="text-2xl font-bold text-gray-900 mt-0.5">{total}</p>}
        </div>
        {changePct !== undefined && (
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${changePct >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
            {changePct >= 0 ? '+' : ''}{changePct.toFixed(1)}%
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height: 120 }} preserveAspectRatio="none">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color.fill} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color.fill} stopOpacity="0.02" />
          </linearGradient>
          {showPrev && (
            <linearGradient id={gradPrevId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color.fillPrev} stopOpacity="0.2" />
              <stop offset="100%" stopColor={color.fillPrev} stopOpacity="0.01" />
            </linearGradient>
          )}
        </defs>
        {[0.25, 0.5, 0.75, 1].map(f => (
          <line key={f} x1={padX} y1={(padY + innerH * (1 - f)).toFixed(1)} x2={padX + innerW} y2={(padY + innerH * (1 - f)).toFixed(1)} stroke="#f3f4f6" strokeWidth="1" />
        ))}
        {showPrev && pre.length === n && (
          <>
            <path d={areaPath(pre)} fill={`url(#${gradPrevId})`} />
            <path d={linePath(pre)} fill="none" stroke="#d1d5db" strokeWidth="1.5" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
          </>
        )}
        <path d={areaPath(days)} fill={`url(#${gradId})`} />
        <path d={linePath(days)} fill="none" stroke={color.stroke} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[10px] text-gray-400 mt-1.5">
        <span>{days[0]?.date}</span>
        {showPrev && <span className="flex items-center gap-1.5"><span className="inline-block w-5 border-b border-dashed border-gray-400" />Kỳ trước</span>}
        <span>{days[days.length - 1]?.date}</span>
      </div>
    </div>
  );
}

function MiniSparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <div className="h-8" />;
  const max = Math.max(...values, 1);
  const w = 80; const h = 32; const n = values.length;
  const xs = values.map((_, i) => (i / (n - 1)) * w);
  const ys = values.map(v => h - 4 - (v / max) * (h - 8));
  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(' ');
  const area = d + ` L ${(xs[n-1]).toFixed(1)} ${h} L ${xs[0].toFixed(1)} ${h} Z`;
  const gradId = `sg-${color.replace('#','')}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height: h }} preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}


type KpiItem = { label: string; value: number; strVal?: string; change?: number; color: string; vals: number[] };

export default function Ga4Report() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [selected, setSelected] = useState('');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [searchParams] = useSearchParams();
  type Ga4Tab = 'overview' | 'pages' | 'landing_pages' | 'sources' | 'channels' | 'campaigns' | 'new_returning' | 'countries' | 'cities' | 'devices' | 'events' | 'conversions' | 'engagement' | 'funnel' | 'realtime' | 'ai';
  const tab = (searchParams.get('tab') as Ga4Tab) ?? 'overview';
  const [aiInsights, setAiInsights] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);

  // ── Funnel ────────────────────────────────────────────────────────────────
  interface FunnelStep { name: string; eventName: string; }
  interface FunnelStepResult { name: string; eventName: string; eventCount: number; rateFromFirst: number; rateFromPrevious: number; droppedFromPrevious: number; }
  interface FunnelResult { funnelName: string; steps: FunnelStepResult[]; }
  const DEFAULT_FUNNEL_STEPS: FunnelStep[] = [
    { name: 'Xem trang', eventName: 'page_view' },
    { name: 'Tương tác', eventName: 'user_engagement' },
    { name: 'Chuyển đổi', eventName: 'purchase' },
  ];
  const [funnelSteps, setFunnelSteps] = useState<FunnelStep[]>(DEFAULT_FUNNEL_STEPS);
  const [funnelResult, setFunnelResult] = useState<FunnelResult | null>(null);
  const [funnelLoading, setFunnelLoading] = useState(false);
  const [funnelName, setFunnelName] = useState('Funnel phân tích');

  // ── Realtime ──────────────────────────────────────────────────────────────
  interface RealtimePage { pagePath: string; activeUsers: number; }
  interface RealtimePageTitle { pageTitle: string; pagePath: string; screenPageViews: number; }
  interface RealtimeSource { source: string; medium: string; activeUsers: number; }
  interface RealtimeCountry { country: string; activeUsers: number; }
  interface RealtimeDevice { deviceCategory: string; activeUsers: number; }
  interface RealtimeMinute { minutesAgo: number; activeUsers: number; }
  interface RealtimeData {
    activeUsers: number;
    activeUsersLast5Min: number;
    usersPerMinute: RealtimeMinute[];
    topPages: RealtimePage[];
    topPageTitles: RealtimePageTitle[];
    topSources: RealtimeSource[];
    topCountries: RealtimeCountry[];
    topDevices: RealtimeDevice[];
  }
  const [realtimeData, setRealtimeData] = useState<RealtimeData | null>(null);
  const [realtimeLoading, setRealtimeLoading] = useState(false);
  const [realtimeLastFetch, setRealtimeLastFetch] = useState<Date | null>(null);
  const REALTIME_INTERVAL = 30_000;

  const fetchRealtime = useCallback(async () => {
    if (!selected) return;
    setRealtimeLoading(true);
    try {
      const res = await api.get(`/marketing/ga4/realtime/${selected}`);
      setRealtimeData(res.data);
      setRealtimeLastFetch(new Date());
    } catch {
      // giữ data cũ nếu lỗi tạm thời
    } finally {
      setRealtimeLoading(false);
    }
  }, [selected]);

  useEffect(() => {
    if (tab !== 'realtime' || !selected) return;
    fetchRealtime();
    const id = setInterval(fetchRealtime, REALTIME_INTERVAL);
    return () => clearInterval(id);
  }, [tab, selected, fetchRealtime]);

  /** Ngày theo múi giờ báo cáo (IP đăng nhập, fallback Intl trình duyệt); đổi TZ → preset tự chỉnh lại. */
  const [reportingTz, setReportingTz] = useState(() => getReportingTimezone());
  useEffect(() => {
    const onTz = () => setReportingTz(getReportingTimezone());
    window.addEventListener(REPORTING_TZ_UPDATED_EVENT, onTz);
    return () => window.removeEventListener(REPORTING_TZ_UPDATED_EVENT, onTz);
  }, []);

  type Ga4RangeMode =
    | { kind: 'preset'; days: number }
    | { kind: 'custom' };

  const [rangeMode, setRangeMode] = useState<Ga4RangeMode>({ kind: 'preset', days: 30 });
  const [fromStr, setFromStr] = useState(() => getLocalDateBounds('30', undefined, undefined, getReportingTimezone()).from);
  const [toStr, setToStr] = useState(() => getLocalDateBounds('30', undefined, undefined, getReportingTimezone()).to);

  const presetDaysEffective = rangeMode.kind === 'preset' ? rangeMode.days : null;
  useEffect(() => {
    if (presetDaysEffective == null) return;
    const { from, to } = getLocalDateBounds(String(presetDaysEffective), undefined, undefined, reportingTz);
    setFromStr(from);
    setToStr(to);
  }, [reportingTz, presetDaysEffective]);
  const [compareOverlay, setCompareOverlay] = useState(true);
  const [showMetricsHelp, setShowMetricsHelp] = useState(false);
  const [showQuotaSettings, setShowQuotaSettings] = useState(false);
  const [syncModules, setSyncModules] = useState({ acquisition: true, engagement: true, events: true });
  const [pageQuery, setPageQuery] = useState('');
  const [sourceQuery, setSourceQuery] = useState('');
  const [pagesSort, setPagesSort] = useState<{ key: 'pagePath' | 'pageViews' | 'users' | 'conversions' | 'pvCvr' | 'avgSessionDuration'; dir: SortDir }>({ key: 'pageViews', dir: 'desc' });
  const [sourcesSort, setSourcesSort] = useState<{ key: 'source' | 'medium' | 'sessions' | 'conversions' | 'cvr'; dir: SortDir }>({ key: 'sessions', dir: 'desc' });
  const [channelQuery, setChannelQuery] = useState('');
  const [countryQuery, setCountryQuery] = useState('');

  const [eventQuery, setEventQuery] = useState('');
  const [eventSort, setEventSort] = useState<{ key: 'eventName' | 'eventCount' | 'keyEvents'; dir: SortDir }>({ key: 'eventCount', dir: 'desc' });

  useEffect(() => {
    api.get('/marketing/ga4/properties').then(r => {
      setProperties(r.data);
      const paramId = searchParams.get('propertyId');
      const found = paramId && r.data.find((p: Property) => p.id === paramId);
      if (found) setSelected(paramId!);
      else if (r.data.length > 0) setSelected(r.data[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selected) return;
    api.get(`/marketing/ga4/tenant-sync-modules?propertyId=${selected}`).then(r => {
      setSyncModules({
        acquisition: r.data.acquisition,
        engagement: r.data.engagement,
        events: r.data.events,
      });
    }).catch(() => { /* ignore if route unavailable */ });
  }, [selected]);

  const loadSummary = useCallback(async () => {
    if (!selected) return;
    setLoading(true);
    try {
      const res = await api.get(`/marketing/ga4/summary/${selected}?from=${fromStr}&to=${toStr}`);
      setSummary(res.data);
    } catch {
      toast.error('Failed to load GA4 data');
    } finally {
      setLoading(false);
    }
  }, [selected, fromStr, toStr]);

  useEffect(() => {
    if (!selected) return;
    loadSummary();
  }, [selected, fromStr, toStr, loadSummary]);

  const applyPreset = (days: number) => {
    setRangeMode({ kind: 'preset', days });
    const { from, to } = getLocalDateBounds(String(days), undefined, undefined, reportingTz);
    setFromStr(from);
    setToStr(to);
  };

  const analyticsMaxDate = latestAnalyticsDateYmd(reportingTz);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await api.post(`/marketing/ga4/sync-metrics/${selected}`);
      toast.success('GA4 data synced (90 days)');
      const pr = await api.get('/marketing/ga4/properties');
      setProperties(pr.data);
      loadSummary();
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { code?: string; message?: string }; status?: number } };
      const d = ax.response?.data;
      const msg = typeof d?.message === 'string' ? d.message : 'Sync failed';
      if (d?.code === 'RATE_LIMIT' || ax.response?.status === 429) toast.error(`Quota / rate limit: ${msg}`);
      else if (d?.code === 'NO_TOKEN' || ax.response?.status === 401) toast.error(`Kết nối Google: ${msg}`);
      else if (d?.code === 'GA4_INVALID_REQUEST' || ax.response?.status === 400) toast.error(`Yêu cầu GA4 không hợp lệ: ${msg}`);
      else toast.error(msg);
    } finally {
      setSyncing(false);
    }
  };

  const prevDaily = useMemo(() => summary?.previousDaily ?? [], [summary?.previousDaily]);
  const syncDay = summary?.lastSyncedAtUtc?.slice(0, 10) ?? null;
  const dataIncompleteForRange = syncDay != null && toStr > syncDay;
  const neverSynced = !summary?.lastSyncedAtUtc;
  const selectedProp = useMemo(() => properties.find(p => p.id === selected), [properties, selected]);
  const syncErrorText = summary?.lastSyncErrorMessage ?? selectedProp?.lastSyncErrorMessage ?? null;
  const syncErrorTime = summary?.lastSyncErrorAtUtc ?? selectedProp?.lastSyncErrorAtUtc ?? null;

  const saveSyncModules = async (next: typeof syncModules) => {
    try {
      const qs = selected ? `?propertyId=${selected}` : '';
      await api.put(`/marketing/ga4/tenant-sync-modules${qs}`, next);
      setSyncModules(next);
      toast.success('Đã lưu module đồng bộ GA4 (theo tenant)');
    } catch (err: unknown) {
      const axErr = err as { response?: { status?: number; data?: { message?: string } }; message?: string };
      const detail = axErr?.response?.data?.message ?? axErr?.message ?? '';
      const status = axErr?.response?.status;
      console.error('[saveSyncModules] PUT failed', { status, detail, err });
      toast.error(detail ? `Lỗi ${status ?? ''}: ${detail}` : 'Không lưu được cấu hình — xem Console để biết chi tiết');
    }
  };


  const pagesFilteredSorted = useMemo(() => {
    if (!summary?.topPages.length) return [];
    const q = pageQuery.trim().toLowerCase();
    const rows = q
      ? summary.topPages.filter(p => p.pagePath.toLowerCase().includes(q))
      : [...summary.topPages];
    const { key, dir } = pagesSort;
    const mul = dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      let va: number | string;
      let vb: number | string;
      if (key === 'pvCvr') {
        va = a.pageViews > 0 ? a.conversions / a.pageViews : 0;
        vb = b.pageViews > 0 ? b.conversions / b.pageViews : 0;
      } else {
        va = a[key];
        vb = b[key];
      }
      if (typeof va === 'string' && typeof vb === 'string') return va.localeCompare(vb) * mul;
      return ((va as number) - (vb as number)) * mul;
    });
  }, [summary?.topPages, pageQuery, pagesSort]);

  const sourcesFilteredSorted = useMemo(() => {
    if (!summary?.topSources.length) return [];
    const q = sourceQuery.trim().toLowerCase();
    const rows = q
      ? summary.topSources.filter(s => `${s.source} ${s.medium}`.toLowerCase().includes(q))
      : [...summary.topSources];
    const { key, dir } = sourcesSort;
    const mul = dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      let va: number | string;
      let vb: number | string;
      if (key === 'cvr') {
        va = a.sessions > 0 ? a.conversions / a.sessions : 0;
        vb = b.sessions > 0 ? b.conversions / b.sessions : 0;
      } else {
        va = a[key];
        vb = b[key];
      }
      if (typeof va === 'string' && typeof vb === 'string') return va.localeCompare(vb) * mul;
      return ((va as number) - (vb as number)) * mul;
    });
  }, [summary?.topSources, sourceQuery, sourcesSort]);

  const channelsFilteredSorted = useMemo(() => {
    const list = summary?.topChannels ?? [];
    if (!list.length) return [];
    const q = channelQuery.trim().toLowerCase();
    const rows = q ? list.filter(c => c.channel.toLowerCase().includes(q)) : [...list];
    return [...rows].sort((a, b) => b.sessions - a.sessions);
  }, [summary?.topChannels, channelQuery]);

  const countriesFilteredSorted = useMemo(() => {
    const list = summary?.topCountries ?? [];
    if (!list.length) return [];
    const q = countryQuery.trim().toLowerCase();
    const rows = q ? list.filter(c => c.country.toLowerCase().includes(q)) : [...list];
    return [...rows].sort((a, b) => b.sessions - a.sessions);
  }, [summary?.topCountries, countryQuery]);

  const devicesFilteredSorted = useMemo(() => {
    const list = summary?.topDevices ?? [];
    return [...list].sort((a, b) => b.sessions - a.sessions);
  }, [summary?.topDevices]);

  const eventsFilteredSorted = useMemo(() => {
    const list = summary?.topEvents ?? [];
    if (!list.length) return [];
    const q = eventQuery.trim().toLowerCase();
    const rows = q ? list.filter(e => e.eventName.toLowerCase().includes(q)) : [...list];
    const { key, dir } = eventSort;
    const mul = dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = a[key];
      const vb = b[key];
      if (typeof va === 'string') return va.localeCompare(vb as string) * mul;
      return ((va as number) - (vb as number)) * mul;
    });
  }, [summary?.topEvents, eventQuery, eventSort]);

  const togglePagesSort = (key: typeof pagesSort.key) => {
    setPagesSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
  };

  const toggleSourcesSort = (key: typeof sourcesSort.key) => {
    setSourcesSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
  };

  const toggleEventSort = (key: typeof eventSort.key) => {
    setEventSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
  };

  const sortMark = (active: boolean, dir: SortDir) => (active ? (dir === 'asc' ? ' ▲' : ' ▼') : '');

  const exportOverviewCsv = () => {
    if (!summary?.daily.length) return;
    const headers = ['Date', 'Sessions', 'Engaged', 'EngagementRate', 'Users', 'PageViews', 'Conversions', 'SessionCVR', 'BounceRate'];
    const rows = [...summary.daily].sort((a, b) => a.date.localeCompare(b.date)).map(d => [
      d.date, d.sessions, d.engagedSessions ?? 0, d.engagementRate ?? 0, d.users, d.pageViews, d.conversions,
      d.sessions > 0 ? (d.conversions / d.sessions) : '', d.bounceRate,
    ]);
    downloadCsv(`ga4-daily-${fromStr}-${toStr}.csv`, headers, rows);
  };

  const exportPagesCsv = () => {
    if (!pagesFilteredSorted.length) return;
    downloadCsv(`ga4-pages-${fromStr}-${toStr}.csv`,
      ['PagePath', 'PageViews', 'Users', 'Conversions', 'PVCVR', 'AvgSessionDuration'],
      pagesFilteredSorted.map(p => [
        p.pagePath, p.pageViews, p.users, p.conversions,
        p.pageViews > 0 ? (p.conversions / p.pageViews) : '', p.avgSessionDuration,
      ]));
  };

  const exportSourcesCsv = () => {
    if (!sourcesFilteredSorted.length) return;
    downloadCsv(`ga4-sources-${fromStr}-${toStr}.csv`,
      ['Source', 'Medium', 'Sessions', 'Conversions', 'SessionCVR'],
      sourcesFilteredSorted.map(s => [
        s.source, s.medium, s.sessions, s.conversions,
        s.sessions > 0 ? (s.conversions / s.sessions) : '',
      ]));
  };

  const exportChannelsCsv = () => {
    if (!channelsFilteredSorted.length) return;
    downloadCsv(`ga4-channels-${fromStr}-${toStr}.csv`, ['Channel', 'Sessions', 'Conversions', 'CVR'],
      channelsFilteredSorted.map(c => [c.channel, c.sessions, c.conversions, c.sessions > 0 ? (c.conversions / c.sessions) : '']));
  };
  const exportCountriesCsv = () => {
    if (!countriesFilteredSorted.length) return;
    downloadCsv(`ga4-countries-${fromStr}-${toStr}.csv`, ['Country', 'Sessions', 'Conversions', 'CVR'],
      countriesFilteredSorted.map(c => [c.country, c.sessions, c.conversions, c.sessions > 0 ? (c.conversions / c.sessions) : '']));
  };
  const exportDevicesCsv = () => {
    if (!devicesFilteredSorted.length) return;
    downloadCsv(`ga4-devices-${fromStr}-${toStr}.csv`, ['Device', 'Sessions', 'Conversions', 'CVR'],
      devicesFilteredSorted.map(c => [c.device, c.sessions, c.conversions, c.sessions > 0 ? (c.conversions / c.sessions) : '']));
  };
  const exportEventsCsv = () => {
    if (!eventsFilteredSorted.length) return;
    downloadCsv(`ga4-events-${fromStr}-${toStr}.csv`, ['EventName', 'EventCount', 'KeyEvents'],
      eventsFilteredSorted.map(e => [e.eventName, e.eventCount, e.keyEvents]));
  };

  const exportLandingPagesCsv = () => {
    const sorted = [...(summary?.topPages ?? [])].sort((a, b) => b.sessions - a.sessions);
    if (!sorted.length) return;
    downloadCsv(`ga4-landing-pages-${fromStr}-${toStr}.csv`,
      ['PagePath', 'Sessions', 'BounceRate%', 'Conversions', 'SessionCVR%'],
      sorted.map(p => [
        p.pagePath, p.sessions, (p.bounceRate * 100).toFixed(1),
        p.conversions, p.sessions > 0 ? ((p.conversions / p.sessions) * 100).toFixed(2) : '',
      ]));
  };

  const handleRunFunnel = async () => {
    if (!selected || funnelSteps.length === 0) return;
    setFunnelLoading(true);
    setFunnelResult(null);
    try {
      const res = await api.post(`/marketing/ga4/funnel/${selected}`, {
        funnelName,
        startDate: fromStr,
        endDate: toStr,
        steps: funnelSteps,
      });
      setFunnelResult(res.data);
    } catch {
      toast.error('Không thể chạy phân tích funnel');
    } finally {
      setFunnelLoading(false);
    }
  };

  const exportConversionsCsv = () => {
    if (!summary) return;
    const pageRows = pagesByConversions.map(p => [
      p.pagePath, p.conversions, p.pageViews, p.pageViews > 0 ? (p.conversions / p.pageViews) : '',
    ]);
    const srcRows = sourcesByConversions.map(s => [
      s.source, s.medium, s.conversions, s.sessions, s.sessions > 0 ? (s.conversions / s.sessions) : '',
    ]);
    downloadCsv(`ga4-conversions-pages-${fromStr}-${toStr}.csv`,
      ['PagePath', 'Conversions', 'PageViews', 'PVCVR'], pageRows);
    downloadCsv(`ga4-conversions-sources-${fromStr}-${toStr}.csv`,
      ['Source', 'Medium', 'Conversions', 'Sessions', 'SessionCVR'], srcRows);
  };

  const pagesByConversions = useMemo(() => {
    if (!summary?.topPages.length) return [];
    return [...summary.topPages].sort((a, b) => b.conversions - a.conversions).slice(0, 15);
  }, [summary?.topPages]);

  const sourcesByConversions = useMemo(() => {
    if (!summary?.topSources.length) return [];
    return [...summary.topSources].sort((a, b) => b.conversions - a.conversions).slice(0, 15);
  }, [summary?.topSources]);

  const periodHint = summary?.previousPeriodStart && summary?.previousPeriodEnd
    ? `${summary.previousPeriodStart} → ${summary.previousPeriodEnd}`
    : '';

  const kpiItems: KpiItem[] = summary ? [
    { label: 'Sessions', value: summary.totalSessions, change: summary.sessionsChangePct, color: '#22c55e', vals: summary.daily.map(d => d.sessions) },
    { label: 'Users', value: summary.totalUsers, color: '#3b82f6', vals: summary.daily.map(d => d.users) },
    { label: 'New Users', value: summary.totalNewUsers ?? 0, change: summary.newUsersChangePct, color: '#06b6d4', vals: [] },
    { label: 'Engaged Sessions', value: summary.totalEngagedSessions ?? 0, change: summary.engagedSessionsChangePct, color: '#14b8a6', vals: summary.daily.map(d => d.engagedSessions ?? 0) },
    { label: 'Conversions', value: summary.totalConversions, change: summary.conversionsChangePct, color: '#8b5cf6', vals: summary.daily.map(d => d.conversions) },
    { label: 'Engagement Rate', value: -1, strVal: ((summary.avgEngagementRate ?? 0) * 100).toFixed(1) + '%', change: summary.engagementRateChangePct, color: '#f59e0b', vals: summary.daily.map(d => (d.engagementRate ?? 0) * 100) },
  ] : [];

  const TAB_TITLES: Record<string, string> = {
    overview: 'Tổng quan', pages: 'Trang (Top Pages)', landing_pages: 'Trang đích',
    sources: 'Nguồn / Medium', channels: 'Kênh thu nạp', campaigns: 'Chiến dịch',
    new_returning: 'Người dùng Mới & Quay lại', countries: 'Quốc gia', cities: 'Thành phố',
    devices: 'Thiết bị', events: 'Sự kiện', conversions: 'Chuyển đổi',
    engagement: 'Tương tác sâu', funnel: 'Phân tích Funnel', realtime: 'Thời gian thực', ai: 'AI Insights',
  };

  return (
    <div className="space-y-4 pb-8">
      {/* ── Alerts ── */}
      {syncErrorText && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <p><strong>Lỗi đồng bộ GA4 gần nhất.</strong>{syncErrorTime && <span className="text-red-800/90"> ({new Date(syncErrorTime).toLocaleString()}) </span>}</p>
          <p className="mt-1 text-xs break-all font-mono opacity-95">{syncErrorText}</p>
          <p className="mt-2 text-xs">Số liệu hiển thị có thể là dữ liệu cũ — thử <strong>Sync Data</strong> sau khi sửa quyền / quota.</p>
        </div>
      )}
      {(neverSynced || dataIncompleteForRange) && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${neverSynced ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-yellow-50 border-yellow-200 text-yellow-900'}`}>
          {neverSynced
            ? <p><strong>Chưa đồng bộ GA4.</strong> Nhấn <strong>Sync Data</strong> để kéo dữ liệu từ Google (tối đa ~90 ngày).</p>
            : <p><strong>Dữ liệu có thể chưa đủ đến cuối kỳ.</strong> Last sync: {syncDay}; kỳ chọn đến <strong>{toStr}</strong>. Chạy lại Sync nếu cần số mới nhất.</p>
          }
        </div>
      )}

      {/* ── Controls card ── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-5 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <select value={selected} onChange={e => setSelected(e.target.value)}
            className="flex-1 min-w-[180px] max-w-xs px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
            {properties.map(p => <option key={p.id} value={p.id}>{p.propertyName}{p.accountName ? ` (${p.accountName})` : ''}</option>)}
            {properties.length === 0 && <option value="">No properties — connect Google first</option>}
          </select>
          <div className="flex items-center gap-2">
            <input type="date" value={fromStr}
              max={analyticsMaxDate}
              onChange={e => { setRangeMode({ kind: 'custom' }); setFromStr(e.target.value); }}
              className="px-2.5 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400" />
            <span className="text-xs text-gray-400">→</span>
            <input type="date" value={toStr}
              max={analyticsMaxDate}
              onChange={e => { setRangeMode({ kind: 'custom' }); setToStr(e.target.value); }}
              className="px-2.5 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400" />
          </div>
          <span className="hidden md:inline-flex text-[11px] text-gray-500 border border-gray-100 rounded-lg px-2 py-1 bg-gray-50" title="Ưu tiên múi giờ theo IP sau đăng nhập; không có thì dùng cài đặt trình duyệt.">
            {reportingTz.split('/').pop()?.replace(/_/g, ' ')} <span className="text-gray-400 ml-1">UTC{getUtcOffsetLabel(reportingTz)}</span>
          </span>
          <div className="flex gap-1">
            {([7, 30, 90] as const).map(d => (
              <button key={d} type="button" onClick={() => applyPreset(d)}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 transition-colors">
                {d}d
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer select-none">
            <input type="checkbox" checked={compareOverlay} onChange={e => setCompareOverlay(e.target.checked)} className="rounded" />
            So sánh kỳ trước
          </label>
          <button onClick={handleSync} disabled={syncing || !selected}
            className="ml-auto px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center gap-2">
            {syncing && <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>}
            {syncing ? 'Syncing...' : 'Sync Data'}
          </button>
          {summary?.lastSyncedAtUtc && (
            <span className="text-[11px] text-gray-400 whitespace-nowrap">
              Last sync: {new Date(summary.lastSyncedAtUtc).toLocaleString()}
            </span>
          )}
        </div>
        <div className="flex items-center gap-4 mt-3 pt-3 border-t border-gray-50">
          <button type="button" onClick={() => setShowMetricsHelp(!showMetricsHelp)}
            className="text-xs text-gray-400 hover:text-gray-700 transition-colors">
            {showMetricsHelp ? '▲' : '▼'} Giải thích chỉ số
          </button>
          <button type="button" onClick={() => setShowQuotaSettings(!showQuotaSettings)}
            className="text-xs text-gray-400 hover:text-gray-700 transition-colors">
            {showQuotaSettings ? '▲' : '▼'} Module đồng bộ
          </button>
          {compareOverlay && periodHint && (
            <span className="text-[11px] text-gray-400 ml-auto">Kỳ so sánh: <strong className="text-gray-600">{periodHint}</strong></span>
          )}
        </div>
        {showMetricsHelp && (
          <div className="mt-3 pt-3 border-t border-gray-50 text-xs text-gray-500 space-y-1.5 leading-relaxed">
            <p><strong className="text-gray-700">Conversions</strong> = tổng key events (GA4), không phải mọi sự kiện.</p>
            <p><strong className="text-gray-700">Engagement rate</strong> = engaged sessions / sessions. <strong className="text-gray-700">Bounce rate</strong> là chỉ số riêng, đừng nhầm với (1 − engagement rate).</p>
            <p><strong className="text-gray-700">So sánh kỳ trước</strong>: cùng số ngày, ngay trước khoảng bạn chọn; chart căn theo thứ tự ngày.</p>
            <p><strong className="text-gray-700">Events</strong>: Event count = số lần gửi event; Key events = chỉ event được đánh dấu key trong GA4.</p>
          </div>
        )}
        {showQuotaSettings && (
          <div className="mt-3 pt-3 border-t border-gray-50 text-xs text-gray-600 space-y-2">
            <p className="font-medium text-gray-700">Bật/tắt nhóm báo cáo GA4 khi <strong>Sync</strong> / job Hangfire (theo tenant)</p>
            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={syncModules.acquisition} onChange={e => void saveSyncModules({ ...syncModules, acquisition: e.target.checked })} /> Acquisition (daily, pages, nguồn, channel, quốc gia, thiết bị)</label>
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={syncModules.engagement} onChange={e => void saveSyncModules({ ...syncModules, engagement: e.target.checked })} /> Engagement (engaged sessions, engagement rate)</label>
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={syncModules.events} onChange={e => void saveSyncModules({ ...syncModules, events: e.target.checked })} /> Events (eventName / eventCount / key events)</label>
            </div>
          </div>
        )}
      </div>

      {/* ── KPI Strip ── */}
      {summary && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {kpiItems.map(kpi => (
              <div key={kpi.label} className="bg-white rounded-2xl border border-gray-100 p-4 relative overflow-hidden hover:shadow-sm transition-shadow">
                <div className="absolute top-0 left-0 right-0 h-0.5 rounded-t-2xl" style={{ background: kpi.color }} />
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide">{kpi.label}</p>
                <p className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">{kpi.strVal ?? fmtNum(kpi.value)}</p>
                {kpi.change !== undefined && (
                  <span className={`text-[11px] font-semibold ${kpi.change >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                    {kpi.change >= 0 ? '↑' : '↓'} {Math.abs(kpi.change).toFixed(1)}%
                  </span>
                )}
                {kpi.vals.length >= 2 && (
                  <div className="mt-2 -mx-1">
                    <MiniSparkline values={kpi.vals} color={kpi.color} />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Page Views', value: fmtNum(summary.totalPageViews), cls: 'font-bold text-gray-800' },
              { label: 'Bounce Rate', value: (summary.avgBounceRate * 100).toFixed(1) + '%', cls: summary.avgBounceRate > 0.7 ? 'text-red-500 font-bold' : summary.avgBounceRate > 0.5 ? 'text-amber-600 font-bold' : 'text-green-600 font-bold' },
              { label: 'Session CVR', value: fmtPct1(summary.sessionConversionRate), cls: 'font-bold text-gray-800' },
              { label: 'Kỳ so sánh', value: summary.previousPeriodStart ? `${summary.previousPeriodStart} → ${summary.previousPeriodEnd}` : '—', cls: 'text-xs font-medium text-gray-500' },
            ].map(k => (
              <div key={k.label} className="bg-white rounded-xl border border-gray-100 px-4 py-3 flex items-center justify-between gap-2">
                <span className="text-xs text-gray-500 shrink-0">{k.label}</span>
                <span className={`text-sm tabular-nums ${k.cls}`}>{k.value}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ── Main content panel ── */}
      {summary && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 bg-gray-50/50">
            <h2 className="text-sm font-semibold text-gray-700">{TAB_TITLES[tab] ?? tab}</h2>
            {(() => {
              const exportMap: Partial<Record<string, () => void>> = {
                overview: exportOverviewCsv, pages: exportPagesCsv, landing_pages: exportLandingPagesCsv,
                sources: exportSourcesCsv, channels: exportChannelsCsv, countries: exportCountriesCsv,
                devices: exportDevicesCsv, events: exportEventsCsv, conversions: exportConversionsCsv,
              };
              const fn = exportMap[tab];
              return fn ? (
                <button type="button" onClick={fn}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 transition-colors">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                  Xuất CSV
                </button>
              ) : null;
            })()}
          </div>
          <div className="overflow-x-auto">
            {tab === 'overview' && (
              summary.daily.length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">
                  No daily rows in this range. Run <strong>Sync Data</strong> or widen the date range.
                </div>
              ) : (
              <table className="w-full text-sm">
                <thead className="bg-gray-50"><tr>
                  {['Date', 'Sessions', 'Engaged', 'Eng. rate', 'Users', 'Page Views', 'Conv.', 'CVR', 'Bounce'].map(h => <th key={h} className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {summary.daily.slice().reverse().map(d => (
                    <tr key={d.date} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 text-gray-700">{d.date}</td>
                      <td className="px-4 py-2.5 font-medium">{fmtNum(d.sessions)}</td>
                      <td className="px-4 py-2.5">{fmtNum(d.engagedSessions ?? 0)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtPct1(d.engagementRate ?? 0)}</td>
                      <td className="px-4 py-2.5">{fmtNum(d.users)}</td>
                      <td className="px-4 py-2.5">{fmtNum(d.pageViews)}</td>
                      <td className="px-4 py-2.5 font-medium text-violet-800">{fmtNum(d.conversions)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{d.sessions > 0 ? ((d.conversions / d.sessions) * 100).toFixed(2) + '%' : '—'}</td>
                      <td className="px-4 py-2.5">{(d.bounceRate * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              )
            )}
            {tab === 'pages' && (
              summary.topPages.length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">No page-level data for this range — run Sync Data.</div>
              ) : (
              <div className="p-3 border-b border-gray-50">
                <input value={pageQuery} onChange={e => setPageQuery(e.target.value)} placeholder="Lọc theo đường dẫn…"
                  className="w-full max-w-md px-3 py-2 border border-gray-200 rounded-lg text-sm" />
              <table className="w-full text-sm">
                <thead className="bg-gray-50"><tr>
                  {([
                    ['Page Path', 'pagePath' as const],
                    ['Page Views', 'pageViews' as const],
                    ['Users', 'users' as const],
                    ['Conversions', 'conversions' as const],
                    ['PV CVR', 'pvCvr' as const],
                    ['Avg Duration', 'avgSessionDuration' as const],
                  ] as const).map(([label, key]) => (
                    <th key={label}>
                      <button type="button" onClick={() => togglePagesSort(key)}
                        className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider hover:text-gray-800 w-full">
                        {label}{sortMark(pagesSort.key === key, pagesSort.dir)}
                      </button>
                    </th>
                  ))}
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {pagesFilteredSorted.map((p, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 text-blue-600 text-xs max-w-xs truncate">{p.pagePath}</td>
                      <td className="px-4 py-2.5 font-medium">{fmtNum(p.pageViews)}</td>
                      <td className="px-4 py-2.5">{fmtNum(p.users)}</td>
                      <td className="px-4 py-2.5 font-medium text-violet-800">{fmtNum(p.conversions)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{p.pageViews > 0 ? ((p.conversions / p.pageViews) * 100).toFixed(2) + '%' : '—'}</td>
                      <td className="px-4 py-2.5">{fmtDur(p.avgSessionDuration)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              )
            )}
            {tab === 'sources' && (
              summary.topSources.length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">No source/medium data for this range — run Sync Data.</div>
              ) : (
              <div className="p-3 border-b border-gray-50">
                <input value={sourceQuery} onChange={e => setSourceQuery(e.target.value)} placeholder="Lọc source / medium…"
                  className="w-full max-w-md px-3 py-2 border border-gray-200 rounded-lg text-sm" />
              <table className="w-full text-sm">
                <thead className="bg-gray-50"><tr>
                  {([
                    ['Source', 'source' as const],
                    ['Medium', 'medium' as const],
                    ['Sessions', 'sessions' as const],
                    ['Conversions', 'conversions' as const],
                    ['Session CVR', 'cvr' as const],
                  ] as const).map(([label, key]) => (
                    <th key={label}>
                      <button type="button" onClick={() => toggleSourcesSort(key)}
                        className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider hover:text-gray-800 w-full">
                        {label}{sortMark(sourcesSort.key === key, sourcesSort.dir)}
                      </button>
                    </th>
                  ))}
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {sourcesFilteredSorted.map((s, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 font-medium">{s.source}</td>
                      <td className="px-4 py-2.5 text-gray-600">{s.medium}</td>
                      <td className="px-4 py-2.5">{fmtNum(s.sessions)}</td>
                      <td className="px-4 py-2.5 font-medium text-violet-800">{fmtNum(s.conversions)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{s.sessions > 0 ? ((s.conversions / s.sessions) * 100).toFixed(2) + '%' : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              )
            )}
            {tab === 'channels' && (
              (summary.topChannels ?? []).length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">No channel data — run Sync Data.</div>
              ) : (
              <div className="p-5">
                <input value={channelQuery} onChange={e => setChannelQuery(e.target.value)} placeholder="Lọc channel…" className="w-full max-w-sm px-3 py-2 border border-gray-200 rounded-lg text-sm mb-5" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div>
                    <div className="flex items-center justify-between mb-1 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                      <span>Nhóm kênh chính của phiên</span><span>Phiên hoạt động</span>
                    </div>
                    {(() => {
                      const maxV = Math.max(1, ...channelsFilteredSorted.map(c => c.sessions));
                      const COLORS = ['#4285f4','#34a853','#fbbc04','#ea4335','#9c27b0','#00acc1','#ff7043','#607d8b'];
                      return channelsFilteredSorted.map((c, i) => (
                        <div key={i} className="py-2.5 border-b border-gray-50 last:border-0">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-sm text-gray-800 font-medium">{c.channel}</span>
                            <span className="text-sm font-semibold text-gray-900">{fmtNum(c.sessions)}</span>
                          </div>
                          <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${(c.sessions / maxV) * 100}%`, background: COLORS[i % COLORS.length] }} />
                          </div>
                          <div className="flex justify-between mt-1 text-[10px] text-gray-400">
                            <span>CVR: {c.sessions > 0 ? ((c.conversions / c.sessions) * 100).toFixed(2) + '%' : '—'}</span>
                            <span>{c.conversions > 0 ? `${fmtNum(c.conversions)} conversions` : ''}</span>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                  <div className="hidden md:block">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Phân bổ phiên theo kênh</p>
                    {(() => {
                      const total = channelsFilteredSorted.reduce((s, c) => s + c.sessions, 0) || 1;
                      const COLORS = ['#4285f4','#34a853','#fbbc04','#ea4335','#9c27b0','#00acc1','#ff7043','#607d8b'];
                      return (
                        <div className="space-y-2">
                          {channelsFilteredSorted.map((c, i) => (
                            <div key={i} className="flex items-center gap-3">
                              <span className="inline-block w-3 h-3 rounded-sm flex-shrink-0" style={{ background: COLORS[i % COLORS.length] }} />
                              <span className="text-sm text-gray-700 flex-1 truncate">{c.channel}</span>
                              <span className="text-sm font-semibold text-gray-600">{((c.sessions / total) * 100).toFixed(1)}%</span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
              )
            )}
            {tab === 'countries' && (
              (summary.topCountries ?? []).length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">No country data — run Sync Data.</div>
              ) : (
              <div className="p-5">
                <input value={countryQuery} onChange={e => setCountryQuery(e.target.value)} placeholder="Lọc country…" className="w-full max-w-sm px-3 py-2 border border-gray-200 rounded-lg text-sm mb-5" />
                {(() => {
                  const maxV = Math.max(1, ...countriesFilteredSorted.map(c => c.sessions));
                  return (
                    <div>
                      <div className="flex items-center justify-between mb-1 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                        <span>Quốc gia</span><div className="flex gap-8"><span>Người dùng đang hoạt động</span><span className="w-20 text-right">Sessions</span></div>
                      </div>
                      {countriesFilteredSorted.map((c, i) => (
                        <div key={i} className="py-2.5 border-b border-gray-50 last:border-0">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-sm text-gray-800 font-medium">{c.country}</span>
                            <div className="flex items-center gap-8">
                              <div className="w-32 h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full bg-blue-500 rounded-full" style={{ width: `${(c.sessions / maxV) * 100}%` }} />
                              </div>
                              <span className="text-sm font-semibold text-gray-900 w-16 text-right">{fmtNum(c.sessions)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
              )
            )}
            {tab === 'cities' && (
              (summary.topCities ?? []).length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">No city data — run Sync Data to populate.</div>
              ) : (
              <div className="p-5">
                {(() => {
                  const maxV = Math.max(1, ...(summary.topCities ?? []).map(c => c.sessions));
                  return (
                    <div>
                      <div className="flex items-center justify-between mb-1 text-xs font-semibold text-gray-400 uppercase tracking-wider">
                        <span>Thành phố</span><span>Sessions</span>
                      </div>
                      {(summary.topCities ?? []).map((c, i) => (
                        <div key={i} className="py-2.5 border-b border-gray-50 last:border-0">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-sm text-gray-800 font-medium">{c.city}</span>
                            <div className="flex items-center gap-4">
                              <div className="w-32 h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full bg-teal-500 rounded-full" style={{ width: `${(c.sessions / maxV) * 100}%` }} />
                              </div>
                              <span className="text-sm font-semibold text-gray-900 w-16 text-right">{fmtNum(c.sessions)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
              )
            )}
            {tab === 'campaigns' && (
              (summary.topCampaigns ?? []).length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">
                  <p>Không có dữ liệu chiến dịch — chạy Sync Data.</p>
                  <p className="text-xs mt-1 text-gray-400">Yêu cầu UTM campaign (utm_campaign) trong GA4.</p>
                </div>
              ) : (() => {
                const camps = summary.topCampaigns ?? [];
                const maxSess = Math.max(1, ...camps.map(c => c.sessions));
                const totalSess = camps.reduce((s, c) => s + c.sessions, 0) || 1;
                const COLORS = ['#4285f4','#34a853','#fbbc04','#ea4335','#9c27b0','#00acc1','#ff7043','#607d8b'];
                return (
                  <div className="p-5 space-y-5">
                    <div className="flex items-center gap-3 text-xs text-gray-500">
                      <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full font-medium">{camps.length} chiến dịch</span>
                      <span>{fmtNum(totalSess)} sessions tổng</span>
                      <span>{fmtNum(camps.reduce((s, c) => s + c.conversions, 0))} conversions</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-3">
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Sessions theo chiến dịch</p>
                        {camps.map((c, i) => {
                          const cvr = c.sessions > 0 ? (c.conversions / c.sessions) * 100 : 0;
                          const color = COLORS[i % COLORS.length];
                          return (
                            <div key={i}>
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-sm text-gray-800 font-medium truncate max-w-[180px]" title={c.campaign}>{c.campaign}</span>
                                <div className="flex items-center gap-3 text-xs flex-shrink-0">
                                  <span className="text-gray-400">CVR: <span className="font-semibold text-gray-700">{cvr.toFixed(2)}%</span></span>
                                  <span className="font-bold text-gray-900">{fmtNum(c.sessions)}</span>
                                </div>
                              </div>
                              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(c.sessions / maxSess) * 100}%`, background: color }} />
                              </div>
                              <div className="flex justify-between mt-0.5 text-[10px] text-gray-400">
                                <span>{((c.sessions / totalSess) * 100).toFixed(1)}% tổng sessions</span>
                                {c.conversions > 0 && <span>{fmtNum(c.conversions)} conversions</span>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Phân bổ sessions</p>
                        <div className="flex h-5 rounded-full overflow-hidden mb-4 gap-px">
                          {camps.map((c, i) => (
                            <div key={i} style={{ width: `${(c.sessions / totalSess) * 100}%`, background: COLORS[i % COLORS.length] }}
                              title={`${c.campaign}: ${((c.sessions / totalSess) * 100).toFixed(1)}%`} />
                          ))}
                        </div>
                        <div className="space-y-2">
                          {camps.map((c, i) => (
                            <div key={i} className="flex items-center justify-between text-sm">
                              <span className="flex items-center gap-2">
                                <span className="inline-block w-3 h-3 rounded-sm flex-shrink-0" style={{ background: COLORS[i % COLORS.length] }} />
                                <span className="text-gray-700 truncate max-w-[160px]" title={c.campaign}>{c.campaign}</span>
                              </span>
                              <span className="font-semibold text-gray-600 text-xs">{((c.sessions / totalSess) * 100).toFixed(1)}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
            {tab === 'devices' && (
              (summary.topDevices ?? []).length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">No device data — run Sync Data.</div>
              ) : (
              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Thiết bị theo phiên</p>
                  {(() => {
                    const devs = devicesFilteredSorted;
                    const maxV = Math.max(1, ...devs.map(d => d.sessions));
                    const DCOLORS: Record<string, string> = { mobile: '#4285f4', desktop: '#34a853', tablet: '#fbbc04' };
                    const icons: Record<string, string> = { mobile: '📱', desktop: '🖥️', tablet: '📒' };
                    return devs.map((d, i) => {
                      const key = d.device.toLowerCase();
                      const color = DCOLORS[key] ?? '#9ca3af';
                      return (
                        <div key={i} className="py-3 border-b border-gray-50 last:border-0">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-medium text-gray-800 flex items-center gap-2">
                              <span>{icons[key] ?? '💻'}</span>{d.device}
                            </span>
                            <span className="text-sm font-bold text-gray-900">{fmtNum(d.sessions)}</span>
                          </div>
                          <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full transition-all" style={{ width: `${(d.sessions / maxV) * 100}%`, background: color }} />
                          </div>
                          <div className="flex justify-between mt-1 text-[10px] text-gray-400">
                            <span>{((d.sessions / Math.max(1, devs.reduce((s, x) => s + x.sessions, 0))) * 100).toFixed(1)}% tổng phiên</span>
                            <span>CVR: {d.sessions > 0 ? ((d.conversions / d.sessions) * 100).toFixed(2) + '%' : '—'}</span>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Phân bổ thiết bị</p>
                  {(() => {
                    const devs = devicesFilteredSorted;
                    const total = Math.max(1, devs.reduce((s, d) => s + d.sessions, 0));
                    const DCOLORS: Record<string, string> = { mobile: '#4285f4', desktop: '#34a853', tablet: '#fbbc04' };
                    const icons: Record<string, string> = { mobile: '📱', desktop: '🖥️', tablet: '📒' };
                    return (
                      <>
                        <div className="flex h-4 rounded-full overflow-hidden mb-4 gap-px">
                          {devs.map((d, i) => {
                            const key = d.device.toLowerCase();
                            return <div key={i} style={{ width: `${(d.sessions / total) * 100}%`, background: DCOLORS[key] ?? '#9ca3af' }} title={d.device} />;
                          })}
                        </div>
                        <div className="space-y-2">
                          {devs.map((d, i) => {
                            const key = d.device.toLowerCase();
                            return (
                              <div key={i} className="flex items-center justify-between text-sm">
                                <span className="flex items-center gap-2">
                                  <span className="inline-block w-3 h-3 rounded-sm" style={{ background: DCOLORS[key] ?? '#9ca3af' }} />
                                  <span>{icons[key] ?? '💻'} {d.device}</span>
                                </span>
                                <span className="font-semibold text-gray-700">{((d.sessions / total) * 100).toFixed(1)}%</span>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
              )
            )}
            {tab === 'events' && (
              (summary.topEvents ?? []).length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">No event breakdown — run <strong>Sync Data</strong> (API + DB migration for EventName).</div>
              ) : (
              <div className="p-3 border-b border-gray-50">
                <input value={eventQuery} onChange={e => setEventQuery(e.target.value)} placeholder="Lọc tên sự kiện…" className="w-full max-w-md px-3 py-2 border border-gray-200 rounded-lg text-sm mb-2" />
              <table className="w-full text-sm">
                <thead className="bg-gray-50"><tr>
                  {([
                    ['Event name', 'eventName' as const], ['Event count', 'eventCount' as const], ['Key events', 'keyEvents' as const],
                  ] as const).map(([label, key]) => (
                    <th key={label}><button type="button" onClick={() => toggleEventSort(key)} className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider hover:text-gray-800 w-full">{label}{sortMark(eventSort.key === key, eventSort.dir)}</button></th>
                  ))}
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {eventsFilteredSorted.map((ev, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 font-medium text-xs max-w-md break-all">{ev.eventName}</td>
                      <td className="px-4 py-2.5">{fmtNum(ev.eventCount)}</td>
                      <td className="px-4 py-2.5 text-violet-800">{fmtNum(ev.keyEvents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              )
            )}
            {tab === 'conversions' && (
              <div className="p-4 space-y-8">
                <div className="rounded-xl border border-violet-100 bg-violet-50/60 px-4 py-3 text-sm text-gray-800">
                  <p className="font-semibold text-violet-900">Period summary</p>
                  <p className="mt-1 text-xs text-gray-700 leading-relaxed">
                    <strong>{fmtNum(summary.totalConversions)}</strong> key events · session CVR <strong>{fmtPct1(summary.sessionConversionRate)}</strong>
                    {summary.totalSessions > 0 && (
                      <> · <strong>{(summary.totalConversions / summary.totalSessions).toFixed(3)}</strong> conv. / session</>
                    )}
                    {' · '}
                    <span className={summary.conversionsChangePct >= 0 ? 'text-green-700' : 'text-red-600'}>
                      {summary.conversionsChangePct >= 0 ? '+' : ''}{summary.conversionsChangePct}% vs prev.
                    </span>
                  </p>
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-gray-800 mb-2">Top pages by conversions</h4>
                  <table className="w-full text-sm border border-gray-100 rounded-xl overflow-hidden">
                    <thead className="bg-gray-50"><tr>
                      {['Page Path', 'Conversions', 'Page Views', 'PV CVR'].map(h => <th key={h} className="text-left px-4 py-2 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>)}
                    </tr></thead>
                    <tbody className="divide-y divide-gray-50">
                      {pagesByConversions.map((p, i) => (
                        <tr key={i} className="hover:bg-gray-50">
                          <td className="px-4 py-2 text-blue-600 text-xs max-w-md truncate">{p.pagePath}</td>
                          <td className="px-4 py-2 font-medium text-violet-800">{fmtNum(p.conversions)}</td>
                          <td className="px-4 py-2">{fmtNum(p.pageViews)}</td>
                          <td className="px-4 py-2 text-gray-600">{p.pageViews > 0 ? ((p.conversions / p.pageViews) * 100).toFixed(2) + '%' : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-gray-800 mb-2">Traffic sources by conversions</h4>
                  <table className="w-full text-sm border border-gray-100 rounded-xl overflow-hidden">
                    <thead className="bg-gray-50"><tr>
                      {['Source', 'Medium', 'Conversions', 'Sessions', 'Session CVR'].map(h => <th key={h} className="text-left px-4 py-2 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>)}
                    </tr></thead>
                    <tbody className="divide-y divide-gray-50">
                      {sourcesByConversions.map((s, i) => (
                        <tr key={i} className="hover:bg-gray-50">
                          <td className="px-4 py-2 font-medium">{s.source}</td>
                          <td className="px-4 py-2 text-gray-600">{s.medium}</td>
                          <td className="px-4 py-2 font-medium text-violet-800">{fmtNum(s.conversions)}</td>
                          <td className="px-4 py-2">{fmtNum(s.sessions)}</td>
                          <td className="px-4 py-2 text-gray-600">{s.sessions > 0 ? ((s.conversions / s.sessions) * 100).toFixed(2) + '%' : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {/* ── LANDING PAGES ── */}
            {tab === 'landing_pages' && (
              (summary?.topPages ?? []).length === 0 ? (
                <div className="px-4 py-12 text-center text-sm text-gray-400">Không có dữ liệu — chạy Sync Data.</div>
              ) : (() => {
                const rows = [...(summary!.topPages)].sort((a, b) => b.sessions - a.sessions);
                const maxSess = Math.max(1, ...rows.map(r => r.sessions));
                return (
                  <div className="p-4 space-y-2">
                    <div className="rounded-xl bg-blue-50 border border-blue-100 px-4 py-3 text-xs text-blue-800 mb-4">
                      <strong>Trang đích (Landing Pages)</strong> — trang người dùng vào đầu tiên trong phiên. Sắp xếp theo số phiên giảm dần. Bounce rate cao (&gt;70%) có thể cần cải thiện nội dung hoặc tốc độ tải.
                    </div>
                    <div className="grid grid-cols-5 gap-2 px-3 pb-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                      <span className="col-span-2">Trang</span>
                      <span className="text-right">Sessions</span>
                      <span className="text-right">Bounce</span>
                      <span className="text-right">CVR</span>
                    </div>
                    {rows.map((p, i) => {
                      const cvr = p.sessions > 0 ? (p.conversions / p.sessions) * 100 : 0;
                      const br = p.bounceRate * 100;
                      const brColor = br > 70 ? 'text-red-500' : br > 50 ? 'text-amber-500' : 'text-green-600';
                      return (
                        <div key={i} className="group rounded-xl border border-gray-100 hover:border-blue-200 hover:bg-blue-50/30 px-3 py-2.5 transition-colors">
                          <div className="grid grid-cols-5 gap-2 items-center mb-1.5">
                            <span className="col-span-2 text-xs text-blue-600 truncate" title={p.pagePath}>{p.pagePath}</span>
                            <span className="text-xs font-semibold text-gray-800 text-right">{fmtNum(p.sessions)}</span>
                            <span className={`text-xs font-semibold text-right ${brColor}`}>{br.toFixed(1)}%</span>
                            <span className="text-xs text-gray-600 text-right">{cvr.toFixed(2)}%</span>
                          </div>
                          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full bg-blue-400 transition-all duration-500"
                              style={{ width: `${(p.sessions / maxSess) * 100}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}

            {/* ── NEW VS RETURNING ── */}
            {tab === 'new_returning' && summary && (() => {
              const newU = summary.totalNewUsers ?? 0;
              const totalU = summary.totalUsers;
              const returning = Math.max(0, totalU - newU);
              const newPct = totalU > 0 ? (newU / totalU) * 100 : 0;
              const retPct = totalU > 0 ? (returning / totalU) * 100 : 0;
              const COLORS = { new: '#4285f4', returning: '#34a853' };
              return (
                <div className="p-5 space-y-6">
                  {/* KPI cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { label: 'Người dùng mới', value: fmtNum(newU), pct: newPct, color: COLORS.new, change: summary.newUsersChangePct },
                      { label: 'Người dùng quay lại', value: fmtNum(returning), pct: retPct, color: COLORS.returning, change: undefined },
                      { label: 'Tỷ lệ người mới', value: newPct.toFixed(1) + '%', color: COLORS.new, change: undefined },
                      { label: 'Tỷ lệ quay lại', value: retPct.toFixed(1) + '%', color: COLORS.returning, change: undefined },
                    ].map(k => (
                      <div key={k.label} className="bg-white rounded-2xl border border-gray-100 p-4 relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-1 h-full rounded-l-2xl" style={{ background: k.color }} />
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide pl-1">{k.label}</p>
                        <p className="text-2xl font-bold text-gray-900 mt-1 pl-1">{k.value}</p>
                        {k.change !== undefined && (
                          <span className={`text-xs pl-1 font-semibold ${k.change >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                            {k.change >= 0 ? '↑' : '↓'} {Math.abs(k.change).toFixed(1)}% vs kỳ trước
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* Visual breakdown */}
                  <div className="bg-white rounded-2xl border border-gray-100 p-5">
                    <h4 className="text-sm font-semibold text-gray-800 mb-4">Phân bổ người dùng</h4>
                    <div className="flex h-8 rounded-full overflow-hidden mb-4 gap-px">
                      <div style={{ width: `${newPct}%`, background: COLORS.new }} title={`Mới: ${newPct.toFixed(1)}%`} className="transition-all" />
                      <div style={{ width: `${retPct}%`, background: COLORS.returning }} title={`Quay lại: ${retPct.toFixed(1)}%`} className="transition-all" />
                    </div>
                    <div className="grid grid-cols-2 gap-6">
                      {[
                        { label: 'Người dùng mới', count: newU, pct: newPct, color: COLORS.new, desc: 'Lần đầu tiên truy cập website trong kỳ.' },
                        { label: 'Người dùng quay lại', count: returning, pct: retPct, color: COLORS.returning, desc: 'Đã từng truy cập trước đây, tiếp tục trong kỳ.' },
                      ].map(s => (
                        <div key={s.label} className="flex items-start gap-3">
                          <span className="inline-block w-4 h-4 rounded-sm flex-shrink-0 mt-0.5" style={{ background: s.color }} />
                          <div>
                            <p className="text-sm font-semibold text-gray-800">{s.label}</p>
                            <p className="text-xl font-bold mt-0.5" style={{ color: s.color }}>{fmtNum(s.count)} <span className="text-sm text-gray-500 font-normal">({s.pct.toFixed(1)}%)</span></p>
                            <p className="text-[11px] text-gray-400 mt-1">{s.desc}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  {/* Daily sessions trend */}
                  {summary.daily.length > 0 && (
                    <div className="bg-white rounded-2xl border border-gray-100 p-5">
                      <h4 className="text-sm font-semibold text-gray-800 mb-1">Xu hướng Users theo ngày</h4>
                      <p className="text-[11px] text-gray-400 mb-3">Tổng người dùng mỗi ngày trong kỳ</p>
                      <AreaChart uid="nr-users" days={summary.daily} prev={prevDaily}
                        getVal={d => d.users}
                        color={{ stroke: COLORS.new, fill: COLORS.new, fillPrev: '#9ca3af' }}
                        title="" showPrev={compareOverlay} />
                    </div>
                  )}
                  {/* Insight */}
                  <div className="rounded-xl bg-amber-50 border border-amber-100 px-4 py-3 text-sm text-amber-900">
                    <p className="font-semibold mb-1">Phân tích nhanh</p>
                    {newPct > 70 && <p>Tỷ lệ người mới cao (&gt;70%) — traffic chủ yếu đến từ acquisition mới. Cân nhắc chiến lược retention (email, push notification, loyalty).</p>}
                    {newPct < 30 && <p>Tỷ lệ người quay lại cao — audience trung thành. Tập trung vào upsell / cross-sell và chuyển đổi sâu hơn.</p>}
                    {newPct >= 30 && newPct <= 70 && <p>Tỷ lệ cân bằng giữa người mới và quay lại — dấu hiệu kênh acquisition và retention đang hoạt động ổn định.</p>}
                  </div>
                </div>
              );
            })()}

            {/* ── ENGAGEMENT ── */}
            {tab === 'engagement' && summary && (() => {
              const avgBr = (summary.avgBounceRate * 100).toFixed(1);
              const avgEr = ((summary.avgEngagementRate ?? 0) * 100).toFixed(1);
              return (
                <div className="p-5 space-y-5">
                  {/* KPI grid */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { label: 'Engaged Sessions', value: fmtNum(summary.totalEngagedSessions ?? 0), change: summary.engagedSessionsChangePct, color: '#14b8a6' },
                      { label: 'Engagement Rate', value: avgEr + '%', change: summary.engagementRateChangePct, color: '#f59e0b' },
                      { label: 'Bounce Rate', value: avgBr + '%', color: '#f97316', change: undefined },
                      { label: 'CVR (Session)', value: fmtPct1(summary.sessionConversionRate), color: '#8b5cf6', change: undefined },
                    ].map(k => (
                      <div key={k.label} className="bg-white rounded-2xl border border-gray-100 p-4 relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-1 h-full rounded-l-2xl" style={{ background: k.color }} />
                        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide pl-1">{k.label}</p>
                        <p className="text-2xl font-bold text-gray-900 mt-1 pl-1">{k.value}</p>
                        {k.change !== undefined && (
                          <span className={`text-xs pl-1 font-semibold ${k.change >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                            {k.change >= 0 ? '↑' : '↓'} {Math.abs(k.change).toFixed(1)}%
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* Trend charts */}
                  {summary.daily.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <AreaChart uid="eng-engaged" days={summary.daily} prev={prevDaily}
                        getVal={d => d.engagedSessions ?? 0}
                        color={{ stroke: '#14b8a6', fill: '#14b8a6', fillPrev: '#9ca3af' }}
                        title="Engaged Sessions" total={fmtNum(summary.totalEngagedSessions ?? 0)}
                        changePct={summary.engagedSessionsChangePct} showPrev={compareOverlay} />
                      <AreaChart uid="eng-rate" days={summary.daily} prev={prevDaily}
                        getVal={d => (d.engagementRate ?? 0) * 100}
                        color={{ stroke: '#f59e0b', fill: '#f59e0b', fillPrev: '#9ca3af' }}
                        title="Engagement Rate (%)" total={avgEr + '%'}
                        changePct={summary.engagementRateChangePct} showPrev={compareOverlay} />
                      <AreaChart uid="eng-bounce" days={summary.daily} prev={prevDaily}
                        getVal={d => d.bounceRate * 100}
                        color={{ stroke: '#f97316', fill: '#f97316', fillPrev: '#9ca3af' }}
                        title="Bounce Rate (%)" total={avgBr + '%'}
                        showPrev={compareOverlay} />
                    </div>
                  )}
                  {/* Daily table */}
                  <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-50">
                      <h4 className="text-sm font-semibold text-gray-800">Chi tiết theo ngày</h4>
                    </div>
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50"><tr>
                        {['Ngày', 'Sessions', 'Engaged', 'Eng. Rate', 'Bounce Rate', 'CVR'].map(h => (
                          <th key={h} className="text-left px-4 py-2.5 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
                        ))}
                      </tr></thead>
                      <tbody className="divide-y divide-gray-50">
                        {summary.daily.slice().reverse().map(d => (
                          <tr key={d.date} className="hover:bg-gray-50">
                            <td className="px-4 py-2 text-gray-700">{d.date}</td>
                            <td className="px-4 py-2 font-medium">{fmtNum(d.sessions)}</td>
                            <td className="px-4 py-2 text-teal-700 font-medium">{fmtNum(d.engagedSessions ?? 0)}</td>
                            <td className="px-4 py-2">{((d.engagementRate ?? 0) * 100).toFixed(1)}%</td>
                            <td className="px-4 py-2">
                              <span className={`font-medium ${d.bounceRate > 0.7 ? 'text-red-500' : d.bounceRate > 0.5 ? 'text-amber-500' : 'text-green-600'}`}>
                                {(d.bounceRate * 100).toFixed(1)}%
                              </span>
                            </td>
                            <td className="px-4 py-2 text-violet-700">{d.sessions > 0 ? ((d.conversions / d.sessions) * 100).toFixed(2) + '%' : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}

            {/* ── FUNNEL ANALYSIS ── */}
            {tab === 'funnel' && (
              <div className="p-5 space-y-6">
                <div className="flex items-start gap-4 flex-wrap">
                  <div className="flex-1 min-w-[260px] space-y-3">
                    <div>
                      <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1 block">Tên Funnel</label>
                      <input value={funnelName} onChange={e => setFunnelName(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-400" />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Các bước Funnel</label>
                        <button type="button"
                          onClick={() => setFunnelSteps(s => [...s, { name: `Bước ${s.length + 1}`, eventName: '' }])}
                          className="text-xs text-blue-600 hover:underline font-medium">+ Thêm bước</button>
                      </div>
                      <div className="space-y-2">
                        {funnelSteps.map((step, i) => (
                          <div key={i} className="flex items-center gap-2 group">
                            <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center flex-shrink-0">{i + 1}</span>
                            <input value={step.name} onChange={e => setFunnelSteps(s => s.map((x, j) => j === i ? { ...x, name: e.target.value } : x))}
                              placeholder="Tên bước" className="w-28 px-2 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-blue-400" />
                            <input value={step.eventName} onChange={e => setFunnelSteps(s => s.map((x, j) => j === i ? { ...x, eventName: e.target.value } : x))}
                              placeholder="GA4 event name" className="flex-1 px-2 py-1.5 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-blue-400 font-mono" />
                            {funnelSteps.length > 2 && (
                              <button type="button" onClick={() => setFunnelSteps(s => s.filter((_, j) => j !== i))}
                                className="w-6 h-6 flex items-center justify-center text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity">×</button>
                            )}
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] text-gray-400 mt-2">Event name phải khớp với tên event trong GA4 (vd: page_view, add_to_cart, purchase).</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={handleRunFunnel} disabled={funnelLoading || !selected || funnelSteps.some(s => !s.eventName.trim())}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2">
                        {funnelLoading
                          ? <><svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Đang phân tích...</>
                          : 'Chạy phân tích'}
                      </button>
                      <button type="button" onClick={() => { setFunnelSteps(DEFAULT_FUNNEL_STEPS); setFunnelResult(null); setFunnelName('Funnel phân tích'); }}
                        className="px-3 py-2 text-xs text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50">Reset</button>
                    </div>
                  </div>
                  {/* Quick templates */}
                  <div className="w-52 flex-shrink-0 space-y-2">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Mẫu nhanh</p>
                    {[
                      { name: 'Ecommerce', steps: [{ name: 'Xem sản phẩm', eventName: 'view_item' }, { name: 'Thêm giỏ', eventName: 'add_to_cart' }, { name: 'Thanh toán', eventName: 'begin_checkout' }, { name: 'Mua', eventName: 'purchase' }] },
                      { name: 'Lead Form', steps: [{ name: 'Xem trang', eventName: 'page_view' }, { name: 'Form view', eventName: 'view_form' }, { name: 'Gửi form', eventName: 'form_submit' }] },
                      { name: 'Engagement', steps: [{ name: 'Session start', eventName: 'session_start' }, { name: 'Tương tác', eventName: 'user_engagement' }, { name: 'Click CTA', eventName: 'click' }] },
                    ].map(t => (
                      <button key={t.name} type="button"
                        onClick={() => { setFunnelSteps(t.steps); setFunnelName(t.name + ' Funnel'); setFunnelResult(null); }}
                        className="w-full text-left px-3 py-2 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50 text-xs text-gray-700 transition-colors">
                        <span className="font-semibold text-gray-800">{t.name}</span>
                        <span className="text-gray-400 block mt-0.5">{t.steps.map(s => s.name).join(' → ')}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Funnel result */}
                {funnelResult && funnelResult.steps.length > 0 && (() => {
                  const maxCount = funnelResult.steps[0]?.eventCount || 1;
                  const STEP_COLORS = ['#4285f4','#34a853','#fbbc04','#ea4335','#9c27b0','#00acc1'];
                  return (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-gray-800">{funnelResult.funnelName}</h4>
                        <span className="text-xs text-gray-400">{fromStr} → {toStr}</span>
                      </div>
                      {/* Waterfall bars */}
                      <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-3">
                        {funnelResult.steps.map((step, i) => {
                          const barW = maxCount > 0 ? (step.eventCount / maxCount) * 100 : 0;
                          const color = STEP_COLORS[i % STEP_COLORS.length];
                          return (
                            <div key={i}>
                              <div className="flex items-center justify-between mb-1.5">
                                <div className="flex items-center gap-2">
                                  <span className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0" style={{ background: color }}>{i + 1}</span>
                                  <span className="text-sm font-medium text-gray-800">{step.name}</span>
                                  <span className="text-[10px] text-gray-400 font-mono">({step.eventName})</span>
                                </div>
                                <div className="flex items-center gap-4 text-xs">
                                  <span className="font-bold text-gray-900">{fmtNum(step.eventCount)}</span>
                                  {i > 0 && (
                                    <>
                                      <span className="text-gray-400">vs 1st: <span className="font-semibold text-gray-700">{(step.rateFromFirst * 100).toFixed(1)}%</span></span>
                                      <span className="text-gray-400">vs prev: <span className={`font-semibold ${step.rateFromPrevious > 0.5 ? 'text-green-600' : 'text-amber-600'}`}>{(step.rateFromPrevious * 100).toFixed(1)}%</span></span>
                                      <span className="text-red-400">-{fmtNum(step.droppedFromPrevious)} rời</span>
                                    </>
                                  )}
                                </div>
                              </div>
                              <div className="h-7 bg-gray-100 rounded-lg overflow-hidden">
                                <div className="h-full rounded-lg transition-all duration-700 flex items-center px-3"
                                  style={{ width: `${barW}%`, background: color, opacity: 1 - i * 0.08 }}>
                                  {barW > 15 && <span className="text-white text-[10px] font-semibold">{barW.toFixed(1)}%</span>}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {/* Summary grid */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div className="bg-blue-50 rounded-xl border border-blue-100 p-3 text-center">
                          <p className="text-[10px] text-blue-600 font-semibold uppercase">Bước đầu</p>
                          <p className="text-xl font-bold text-blue-700 mt-0.5">{fmtNum(funnelResult.steps[0]?.eventCount ?? 0)}</p>
                        </div>
                        <div className="bg-green-50 rounded-xl border border-green-100 p-3 text-center">
                          <p className="text-[10px] text-green-600 font-semibold uppercase">Bước cuối</p>
                          <p className="text-xl font-bold text-green-700 mt-0.5">{fmtNum(funnelResult.steps[funnelResult.steps.length - 1]?.eventCount ?? 0)}</p>
                        </div>
                        <div className="bg-violet-50 rounded-xl border border-violet-100 p-3 text-center">
                          <p className="text-[10px] text-violet-600 font-semibold uppercase">Tỷ lệ hoàn thành</p>
                          <p className="text-xl font-bold text-violet-700 mt-0.5">{((funnelResult.steps[funnelResult.steps.length - 1]?.rateFromFirst ?? 0) * 100).toFixed(1)}%</p>
                        </div>
                        <div className="bg-red-50 rounded-xl border border-red-100 p-3 text-center">
                          <p className="text-[10px] text-red-600 font-semibold uppercase">Tổng rời bỏ</p>
                          <p className="text-xl font-bold text-red-600 mt-0.5">{fmtNum(funnelResult.steps.slice(1).reduce((s, x) => s + x.droppedFromPrevious, 0))}</p>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {!funnelResult && !funnelLoading && (
                  <div className="text-center py-10 text-gray-400">
                    <svg className="w-10 h-10 mx-auto mb-3 text-gray-200" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M3 3a1 1 0 011-1h12a1 1 0 011 1v3a1 1 0 01-.293.707L12 11.414V15a1 1 0 01-.293.707l-2 2A1 1 0 018 17v-5.586L3.293 6.707A1 1 0 013 6V3z" clipRule="evenodd" /></svg>
                    <p className="text-sm">Điền event name các bước rồi nhấn <strong>Chạy phân tích</strong>.</p>
                    <p className="text-xs mt-1">Dữ liệu được lấy trực tiếp từ GA4 API theo kỳ đã chọn.</p>
                  </div>
                )}
              </div>
            )}

            {tab === 'realtime' && (
              <div className="p-5 space-y-6">
                {/* Header */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-sm font-semibold text-gray-800">Dữ liệu thời gian thực</span>
                    {realtimeLastFetch && (
                      <span className="text-xs text-gray-400">· Cập nhật {realtimeLastFetch.toLocaleTimeString()} · tự làm mới sau 30s</span>
                    )}
                  </div>
                  <button type="button" onClick={fetchRealtime} disabled={realtimeLoading}
                    className="px-3 py-1.5 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-50">
                    {realtimeLoading ? 'Đang tải...' : '↻ Làm mới'}
                  </button>
                </div>

                {realtimeLoading && !realtimeData && (
                  <div className="text-center py-12 text-gray-400 text-sm">Đang tải dữ liệu realtime...</div>
                )}

                {realtimeData && (() => {
                  const maxMin = Math.max(1, ...realtimeData.usersPerMinute.map(m => m.activeUsers));
                  return (
                    <>
                      {/* ── Row 1: KPI cards ───────────────────────────────── */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-2xl border border-green-100 p-6 text-center">
                          <p className="text-[10px] font-semibold text-green-700 uppercase tracking-widest mb-1">Đang hoạt động (30 phút)</p>
                          <p className="text-6xl font-bold text-green-600 tabular-nums leading-none">{realtimeData.activeUsers}</p>
                          <p className="text-xs text-gray-500 mt-2">người dùng trên website</p>
                        </div>
                        <div className="bg-gradient-to-br from-blue-50 to-sky-50 rounded-2xl border border-blue-100 p-6 text-center">
                          <p className="text-[10px] font-semibold text-blue-700 uppercase tracking-widest mb-1">Đang hoạt động (5 phút)</p>
                          <p className="text-6xl font-bold text-blue-600 tabular-nums leading-none">{realtimeData.activeUsersLast5Min}</p>
                          <p className="text-xs text-gray-500 mt-2">người dùng trong 5 phút qua</p>
                        </div>
                      </div>

                      {/* ── Row 2: Bar chart người dùng/phút ──────────────── */}
                      <div className="bg-white rounded-2xl border border-gray-100 p-5">
                        <h4 className="text-sm font-semibold text-gray-800 mb-4">Người dùng theo phút (30 phút qua)</h4>
                        <div className="flex items-end gap-0.5 h-24">
                          {realtimeData.usersPerMinute.slice().reverse().map((m) => (
                            <div key={m.minutesAgo} className="flex-1 flex flex-col justify-end h-full group relative">
                              <div
                                className={`w-full rounded-t transition-all duration-300 ${m.minutesAgo <= 4 ? 'bg-blue-400 hover:bg-blue-600' : 'bg-green-300 hover:bg-green-500'}`}
                                style={{ height: `${(m.activeUsers / maxMin) * 100}%`, minHeight: m.activeUsers > 0 ? '3px' : '1px' }}
                              />
                              <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-[10px] px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-10">
                                -{m.minutesAgo}p: {m.activeUsers}
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-between text-[10px] text-gray-400 mt-1">
                          <span>-30 phút</span>
                          <span className="flex items-center gap-1">
                            <span className="inline-block w-2 h-2 rounded-sm bg-blue-400" /> 5 phút gần nhất
                            <span className="inline-block w-2 h-2 rounded-sm bg-green-300 ml-2" /> 6-30 phút
                          </span>
                          <span>Hiện tại</span>
                        </div>
                      </div>

                      {/* ── Row 3: 3 cột ──────────────────────────────────── */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {/* Top Sources */}
                        {([
                          {
                            title: 'Nguồn truy cập', color: 'blue',
                            items: realtimeData.topSources.map(s => ({ label: `${s.source} / ${s.medium}`, value: s.activeUsers })),
                          },
                          {
                            title: 'Thiết bị', color: 'violet',
                            items: realtimeData.topDevices.map(d => ({ label: d.deviceCategory, value: d.activeUsers })),
                          },
                          {
                            title: 'Quốc gia', color: 'amber',
                            items: realtimeData.topCountries.map(c => ({ label: c.country, value: c.activeUsers })),
                          },
                        ] as { title: string; color: string; items: { label: string; value: number }[] }[]).map(col => {
                          const barColor = col.color === 'blue' ? 'bg-blue-400' : col.color === 'violet' ? 'bg-violet-400' : 'bg-amber-400';
                          const max = col.items[0]?.value || 1;
                          return (
                            <div key={col.title} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                              <div className="px-4 py-3 border-b border-gray-50 flex items-center justify-between">
                                <h4 className="text-sm font-semibold text-gray-800">{col.title}</h4>
                              </div>
                              {col.items.length === 0 ? (
                                <p className="px-4 py-6 text-xs text-gray-400 text-center">Không có dữ liệu</p>
                              ) : (
                                <ul className="divide-y divide-gray-50">
                                  {col.items.map((item, i) => (
                                    <li key={i} className="px-4 py-2.5">
                                      <div className="flex items-center justify-between mb-1">
                                        <span className="text-xs text-gray-700 truncate max-w-[160px]" title={item.label}>{item.label}</span>
                                        <span className="text-xs font-semibold text-gray-800 ml-2 shrink-0">{item.value}</span>
                                      </div>
                                      <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                                        <div className={`h-full ${barColor} rounded-full transition-all duration-500`}
                                          style={{ width: `${(item.value / max) * 100}%` }} />
                                      </div>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* ── Row 4: Top Pages & Page Titles ────────────────── */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                          <div className="px-4 py-3 border-b border-gray-50">
                            <h4 className="text-sm font-semibold text-gray-800">Trang đang có người dùng</h4>
                            <p className="text-[10px] text-gray-400">theo active users</p>
                          </div>
                          {realtimeData.topPages.length === 0 ? (
                            <p className="px-4 py-6 text-xs text-gray-400 text-center">Không có dữ liệu</p>
                          ) : (
                            <ul className="divide-y divide-gray-50">
                              {realtimeData.topPages.map((p, i) => {
                                const max = realtimeData.topPages[0]?.activeUsers || 1;
                                return (
                                  <li key={i} className="px-4 py-2.5">
                                    <div className="flex items-center justify-between mb-1">
                                      <span className="text-xs text-blue-600 truncate max-w-[220px]" title={p.pagePath}>{p.pagePath}</span>
                                      <span className="text-xs font-semibold text-gray-800 ml-2 shrink-0">{p.activeUsers}</span>
                                    </div>
                                    <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                                      <div className="h-full bg-green-400 rounded-full transition-all duration-500" style={{ width: `${(p.activeUsers / max) * 100}%` }} />
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>

                        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                          <div className="px-4 py-3 border-b border-gray-50">
                            <h4 className="text-sm font-semibold text-gray-800">Lượt xem theo tiêu đề trang</h4>
                            <p className="text-[10px] text-gray-400">theo screen page views</p>
                          </div>
                          {realtimeData.topPageTitles.length === 0 ? (
                            <p className="px-4 py-6 text-xs text-gray-400 text-center">Không có dữ liệu</p>
                          ) : (
                            <ul className="divide-y divide-gray-50">
                              {realtimeData.topPageTitles.map((t, i) => {
                                const max = realtimeData.topPageTitles[0]?.screenPageViews || 1;
                                return (
                                  <li key={i} className="px-4 py-2.5">
                                    <div className="flex items-center justify-between mb-0.5">
                                      <span className="text-xs text-gray-800 font-medium truncate max-w-[200px]" title={t.pageTitle}>{t.pageTitle || '(no title)'}</span>
                                      <span className="text-xs font-semibold text-gray-800 ml-2 shrink-0">{t.screenPageViews}</span>
                                    </div>
                                    <p className="text-[10px] text-gray-400 truncate mb-1" title={t.pagePath}>{t.pagePath}</p>
                                    <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                                      <div className="h-full bg-teal-400 rounded-full transition-all duration-500" style={{ width: `${(t.screenPageViews / max) * 100}%` }} />
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}

                {!realtimeData && !realtimeLoading && (
                  <p className="text-center text-sm text-gray-400 py-6">Nhấn <strong>↻ Làm mới</strong> hoặc chờ tự động tải dữ liệu.</p>
                )}
              </div>
            )}

            {tab === 'ai' && (
              <div className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-gray-800">AI Insights</h3>
                    <p className="text-xs text-gray-400 mt-0.5">Phân tích tự động dựa trên dữ liệu GA4 hiện tại</p>
                  </div>
                  <button
                    onClick={async () => {
                      if (!summary) return;
                      setAiLoading(true);
                      try {
                        const ctx = `GA4 Property summary:\n- Sessions: ${summary.totalSessions.toLocaleString()} (${summary.sessionsChangePct?.toFixed(1) ?? 0}% vs prev)\n- Users: ${summary.totalUsers.toLocaleString()}\n- New Users: ${(summary.totalNewUsers ?? 0).toLocaleString()}\n- Page Views: ${summary.totalPageViews.toLocaleString()}\n- Conversions: ${summary.totalConversions.toLocaleString()} (${summary.conversionsChangePct?.toFixed(1) ?? 0}% vs prev)\n- Bounce Rate: ${(summary.avgBounceRate * 100).toFixed(1)}%\n- Engagement Rate: ${((summary.avgEngagementRate ?? 0) * 100).toFixed(1)}%\n- CVR: ${(summary.sessionConversionRate * 100).toFixed(2)}%\nTop pages: ${summary.topPages?.slice(0, 5).map(p => `${p.pagePath} (${p.pageViews} views)`).join(', ') ?? 'N/A'}\nTop sources: ${summary.topSources?.slice(0, 5).map(s => `${s.source}/${s.medium} (${s.sessions})`).join(', ') ?? 'N/A'}`;
                        const res = await api.post('/marketing/ai/insights', { dataContext: ctx, language: 'vi' });
                        setAiInsights(res.data.insights);
                      } catch {
                        setAiInsights('Không thể tải AI insights. Kiểm tra cấu hình OpenAI API Key.');
                      } finally {
                        setAiLoading(false);
                      }
                    }}
                    disabled={aiLoading || !summary}
                    className="px-4 py-2 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50"
                  >
                    {aiLoading ? 'Đang phân tích...' : '✦ Phân tích AI'}
                  </button>
                </div>
                {aiInsights && (
                  <div className="bg-gradient-to-br from-purple-50 to-blue-50 rounded-xl p-5 border border-purple-100">
                    <div className="space-y-2">
                      {aiInsights.split('\n').filter(l => l.trim()).map((line, i) => (
                        <p key={i} className="text-sm text-gray-700 leading-relaxed">{line}</p>
                      ))}
                    </div>
                  </div>
                )}
                {!aiInsights && !aiLoading && (
                  <div className="text-center py-12 text-gray-400">
                    <p className="text-4xl mb-3">✦</p>
                    <p className="text-sm">Nhấn <strong>Phân tích AI</strong> để nhận nhận xét từ GPT về hiệu suất GA4.</p>
                  </div>
                )}
              </div>
            )}

            {loading && <div className="text-center py-8 text-gray-400 text-sm">Loading...</div>}
          </div>
        </div>
      )}

      {!summary && !loading && selected && (
        <div className="text-center py-12 text-gray-400">
          <p>No data yet. Click <strong>Sync Data</strong> to fetch from Google Analytics.</p>
        </div>
      )}
    </div>
  );
}
