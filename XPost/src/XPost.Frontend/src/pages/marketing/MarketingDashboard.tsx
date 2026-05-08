import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../lib/axios';

interface Connection { id: string; googleEmail: string; gscSiteCount: number; ga4PropertyCount: number; }
interface GscSite { id: string; siteUrl: string; lastSyncedAtUtc: string | null; }
interface Ga4Property { id: string; propertyName: string; lastSyncedAtUtc: string | null; }
interface GscSummary { totalClicks: number; totalImpressions: number; avgCtr: number; avgPosition: number; clicksChangePct: number; daily: { date: string; clicks: number; impressions: number }[]; }
interface Ga4Summary {
  totalSessions: number;
  totalUsers: number;
  totalPageViews: number;
  totalConversions: number;
  totalEngagedSessions?: number;
  avgEngagementRate?: number;
  engagedSessionsChangePct?: number;
  sessionConversionRate: number;
  avgBounceRate: number;
  sessionsChangePct: number;
  conversionsChangePct: number;
  lastSyncedAtUtc?: string | null;
  daily: { date: string; sessions: number; users: number; conversions: number; engagedSessions?: number }[];
}

function StatCard({ label, value, sub, change, color = 'blue' }: { label: string; value: string; sub?: string; change?: number; color?: string }) {
  const colors: Record<string, string> = { blue: 'bg-blue-50 text-blue-700', green: 'bg-green-50 text-green-700', purple: 'bg-purple-50 text-purple-700', orange: 'bg-orange-50 text-orange-700' };
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-3xl font-bold text-gray-900 mt-1">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      {change !== undefined && (
        <span className={`inline-block mt-2 px-2 py-0.5 rounded-full text-xs font-medium ${colors[color]} ${change >= 0 ? '' : 'bg-red-50 text-red-600'}`}>
          {change >= 0 ? '+' : ''}{change.toFixed(1)}% vs prev period
        </span>
      )}
    </div>
  );
}

function MiniChart({ data, dataKey, barClass = 'bg-blue-200 hover:bg-blue-400' }: { data: { date: string; [k: string]: number | string }[]; dataKey: string; barClass?: string }) {
  if (!data.length) return <div className="h-16 flex items-center justify-center text-xs text-gray-400">No data</div>;
  const slice = data.slice(-30);
  const values = slice.map(d => {
    const v = Number(d[dataKey]);
    return Number.isFinite(v) ? v : 0;
  });
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-0.5 h-14 mt-2">
      {values.map((v, i) => (
        <div key={i} className={`flex-1 rounded-t transition-colors ${barClass}`}
          style={{ height: `${(v / max) * 100}%`, minHeight: '2px' }}
          title={`${slice[i]?.date}: ${v.toLocaleString()}`} />
      ))}
    </div>
  );
}

export default function MarketingDashboard() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [sites, setSites] = useState<GscSite[]>([]);
  const [properties, setProperties] = useState<Ga4Property[]>([]);
  const [gscSummary, setGscSummary] = useState<GscSummary | null>(null);
  const [ga4Summary, setGa4Summary] = useState<Ga4Summary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [connRes, siteRes, propRes] = await Promise.all([
          api.get('/marketing/google/connections'),
          api.get('/marketing/gsc/sites'),
          api.get('/marketing/ga4/properties'),
        ]);
        setConnections(connRes.data);
        setSites(siteRes.data);
        setProperties(propRes.data);

        if (siteRes.data.length > 0) {
          const s = await api.get(`/marketing/gsc/summary/${siteRes.data[0].id}`);
          setGscSummary(s.data);
        }
        if (propRes.data.length > 0) {
          const p = await api.get(`/marketing/ga4/summary/${propRes.data[0].id}`);
          setGa4Summary(p.data);
        }
      } catch (e) {
        console.error('[MarketingDashboard] load failed', e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) return <div className="text-center py-12 text-gray-400">Loading marketing data...</div>;

  const noData = connections.length === 0;

  return (
    <div className="space-y-6">
      {noData && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
          <svg className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <div>
            <p className="text-sm font-medium text-amber-800">Google account not connected</p>
            <p className="text-xs text-amber-700 mt-0.5">
              <Link to="/marketing/connect" className="underline font-semibold">Connect your Google account</Link> to start seeing marketing data.
            </p>
          </div>
        </div>
      )}

      {/* Quick stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total Clicks (30d)" value={(gscSummary?.totalClicks ?? 0).toLocaleString()} change={gscSummary?.clicksChangePct} color="blue" />
        <StatCard label="Impressions (30d)" value={(gscSummary?.totalImpressions ?? 0).toLocaleString()} sub={`Avg pos ${gscSummary?.avgPosition?.toFixed(1) ?? '-'}`} color="purple" />
        <StatCard label="Sessions (30d)" value={(ga4Summary?.totalSessions ?? 0).toLocaleString()} change={ga4Summary?.sessionsChangePct} color="green" />
        <StatCard label="Users (30d)" value={(ga4Summary?.totalUsers ?? 0).toLocaleString()} sub={`Bounce ${((ga4Summary?.avgBounceRate ?? 0) * 100).toFixed(1)}%`} color="orange" />
        <StatCard label="Engaged sessions (30d)" value={(ga4Summary?.totalEngagedSessions ?? 0).toLocaleString()} sub={ga4Summary?.lastSyncedAtUtc ? `GA4 sync ${new Date(ga4Summary.lastSyncedAtUtc).toLocaleDateString()}` : undefined} change={ga4Summary?.engagedSessionsChangePct} color="green" />
        <StatCard label="Engagement rate (avg)" value={`${((ga4Summary?.avgEngagementRate ?? 0) * 100).toFixed(1)}%`} sub="Daily average" color="purple" />
        <StatCard label="Conversions (30d)" value={(ga4Summary?.totalConversions ?? 0).toLocaleString()} change={ga4Summary?.conversionsChangePct} color="green" />
        <StatCard label="Session conv. rate" value={`${((ga4Summary?.sessionConversionRate ?? 0) * 100).toFixed(2)}%`} sub="GA4 (key events)" color="purple" />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-gray-800">Organic Clicks</h3>
            <Link to="/marketing/gsc" className="text-xs text-blue-600 hover:underline">View report →</Link>
          </div>
          <MiniChart data={gscSummary?.daily ?? []} dataKey="clicks" />
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-gray-800">Sessions</h3>
            <Link to="/marketing/ga4" className="text-xs text-blue-600 hover:underline">View report →</Link>
          </div>
          <MiniChart data={ga4Summary?.daily ?? []} dataKey="sessions" barClass="bg-green-200 hover:bg-green-500" />
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-gray-800">Engaged sessions</h3>
            <Link to="/marketing/ga4" className="text-xs text-blue-600 hover:underline">View report →</Link>
          </div>
          <MiniChart data={ga4Summary?.daily ?? []} dataKey="engagedSessions" barClass="bg-teal-200 hover:bg-teal-500" />
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-gray-800">Conversions</h3>
            <Link to="/marketing/ga4" className="text-xs text-blue-600 hover:underline">View report →</Link>
          </div>
          <MiniChart data={ga4Summary?.daily ?? []} dataKey="conversions" barClass="bg-violet-200 hover:bg-violet-500" />
        </div>
      </div>

      {/* Connected accounts overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h3 className="font-semibold text-gray-800 mb-3">Connected Accounts</h3>
          {connections.length === 0 ? (
            <p className="text-sm text-gray-400">None connected</p>
          ) : connections.map(c => (
            <div key={c.id} className="flex items-center gap-2 py-1">
              <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 text-xs font-bold uppercase">{c.googleEmail[0]}</div>
              <span className="text-sm text-gray-700 truncate">{c.googleEmail}</span>
            </div>
          ))}
          <Link to="/marketing/connect" className="mt-3 inline-block text-xs text-blue-600 hover:underline">Manage accounts →</Link>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h3 className="font-semibold text-gray-800 mb-3">GSC Sites ({sites.length})</h3>
          {sites.slice(0, 4).map(s => (
            <div key={s.id} className="py-1">
              <p className="text-sm text-gray-700 truncate">{s.siteUrl}</p>
              <p className="text-xs text-gray-400">{s.lastSyncedAtUtc ? `Last sync: ${new Date(s.lastSyncedAtUtc).toLocaleDateString()}` : 'Not synced'}</p>
            </div>
          ))}
          <Link to="/marketing/gsc" className="mt-3 inline-block text-xs text-blue-600 hover:underline">View GSC report →</Link>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5">
          <h3 className="font-semibold text-gray-800 mb-3">GA4 Properties ({properties.length})</h3>
          {properties.slice(0, 4).map(p => (
            <div key={p.id} className="py-1">
              <p className="text-sm text-gray-700 truncate">{p.propertyName}</p>
              <p className="text-xs text-gray-400">{p.lastSyncedAtUtc ? `Last sync: ${new Date(p.lastSyncedAtUtc).toLocaleDateString()}` : 'Not synced'}</p>
            </div>
          ))}
          <Link to="/marketing/ga4" className="mt-3 inline-block text-xs text-blue-600 hover:underline">View GA4 report →</Link>
        </div>
      </div>
    </div>
  );
}
