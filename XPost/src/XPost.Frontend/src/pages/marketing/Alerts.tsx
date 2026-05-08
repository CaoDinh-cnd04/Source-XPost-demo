import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';

interface AlertItem { id: string; name: string; metricType: string; condition: string; threshold: number; compareWith: string; isActive: boolean; notificationEmail: string; lastTriggeredAtUtc: string | null; gscSiteUrl: string | null; ga4PropertyName: string | null; }
interface Trigger { id: string; triggeredAtUtc: string; currentValue: number; previousValue: number; changePercent: number; message: string; emailSent: boolean; }
interface GscSite { id: string; siteUrl: string; }
interface Ga4Property { id: string; propertyName: string; }

const METRIC_LABELS: Record<string, string> = {
  CLICKS: 'Clicks', IMPRESSIONS: 'Impressions', POSITION: 'Position', CTR: 'CTR',
  SESSIONS: 'Sessions', USERS: 'Users', PAGEVIEWS: 'Page Views', BOUNCE_RATE: 'Bounce Rate',
  CONVERSIONS: 'Conversions', ENGAGED_SESSIONS: 'Engaged sessions', ENGAGEMENT_RATE: 'Engagement rate',
};
const CONDITION_LABELS: Record<string, string> = { DECREASE_PCT: 'Drops by %', INCREASE_PCT: 'Increases by %', BELOW: 'Falls below', ABOVE: 'Rises above' };
const COMPARE_LABELS: Record<string, string> = { PREVIOUS_DAY: 'Previous day', PREVIOUS_WEEK: 'Previous week' };

export default function Alerts() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [sites, setSites] = useState<GscSite[]>([]);
  const [props, setProps] = useState<Ga4Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [triggers, setTriggers] = useState<{ id: string; list: Trigger[] } | null>(null);
  const [evaluating, setEvaluating] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', metricType: 'CLICKS', sourceType: 'gsc', gscSiteId: '', ga4PropertyId: '', condition: 'DECREASE_PCT', threshold: 20, compareWith: 'PREVIOUS_DAY', notificationEmail: '', isActive: true });

  const load = async () => {
    try {
      const [aRes, siteRes, propRes] = await Promise.all([
        api.get('/marketing/alerts'),
        api.get('/marketing/gsc/sites'),
        api.get('/marketing/ga4/properties'),
      ]);
      setAlerts(aRes.data);
      setSites(siteRes.data);
      setProps(propRes.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const gscMetrics = ['CLICKS', 'IMPRESSIONS', 'POSITION', 'CTR'];
  const ga4Metrics = ['SESSIONS', 'USERS', 'PAGEVIEWS', 'CONVERSIONS', 'ENGAGED_SESSIONS', 'ENGAGEMENT_RATE', 'BOUNCE_RATE'];
  const availableMetrics = form.sourceType === 'gsc' ? gscMetrics : ga4Metrics;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/marketing/alerts', {
        name: form.name,
        metricType: form.metricType,
        gscSiteId: form.sourceType === 'gsc' ? (form.gscSiteId || null) : null,
        ga4PropertyId: form.sourceType === 'ga4' ? (form.ga4PropertyId || null) : null,
        condition: form.condition,
        threshold: form.threshold,
        compareWith: form.compareWith,
        notificationEmail: form.notificationEmail,
        isActive: form.isActive,
      });
      toast.success('Alert created');
      setShowForm(false);
      load();
    } catch {
      toast.error('Failed to create alert');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this alert?')) return;
    try {
      await api.delete(`/marketing/alerts/${id}`);
      toast.success('Deleted');
      load();
    } catch {
      toast.error('Delete failed');
    }
  };

  const handleEvaluate = async (id: string) => {
    setEvaluating(id);
    try {
      await api.post(`/marketing/alerts/${id}/evaluate`);
      toast.success('Alert evaluated');
      load();
    } catch {
      toast.error('Evaluation failed');
    } finally {
      setEvaluating(null);
    }
  };

  const loadTriggers = async (id: string) => {
    const res = await api.get(`/marketing/alerts/${id}/triggers`);
    setTriggers({ id, list: res.data });
  };

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <button onClick={() => setShowForm(!showForm)}
          className="px-4 py-2 bg-orange-600 text-white rounded-xl text-sm hover:bg-orange-700">
          {showForm ? 'Cancel' : '+ New Alert'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-gray-100 p-6 space-y-4">
          <h3 className="font-semibold text-gray-800">Create Alert</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Alert Name</label>
              <input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" placeholder="Clicks dropped alert" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Data Source</label>
              <select value={form.sourceType} onChange={e => setForm(f => ({ ...f, sourceType: e.target.value, metricType: e.target.value === 'gsc' ? 'CLICKS' : 'SESSIONS' }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white">
                <option value="gsc">Search Console</option>
                <option value="ga4">Google Analytics 4</option>
              </select>
            </div>
            {form.sourceType === 'gsc' ? (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">GSC Site</label>
                <select value={form.gscSiteId} onChange={e => setForm(f => ({ ...f, gscSiteId: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white">
                  <option value="">Select site...</option>
                  {sites.map(s => <option key={s.id} value={s.id}>{s.siteUrl}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">GA4 Property</label>
                <select value={form.ga4PropertyId} onChange={e => setForm(f => ({ ...f, ga4PropertyId: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white">
                  <option value="">Select property...</option>
                  {props.map(p => <option key={p.id} value={p.id}>{p.propertyName}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Metric</label>
              <select value={form.metricType} onChange={e => setForm(f => ({ ...f, metricType: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white">
                {availableMetrics.map(m => <option key={m} value={m}>{METRIC_LABELS[m]}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Condition</label>
              <select value={form.condition} onChange={e => setForm(f => ({ ...f, condition: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white">
                {Object.entries(CONDITION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Threshold</label>
              <input type="number" required value={form.threshold} onChange={e => setForm(f => ({ ...f, threshold: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Compare With</label>
              <select value={form.compareWith} onChange={e => setForm(f => ({ ...f, compareWith: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white">
                {Object.entries(COMPARE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Notification Email</label>
              <input type="email" required value={form.notificationEmail} onChange={e => setForm(f => ({ ...f, notificationEmail: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" placeholder="alert@example.com" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-orange-600 text-white rounded-lg text-sm hover:bg-orange-700">Create Alert</button>
          </div>
        </form>
      )}

      {loading ? <div className="text-center py-8 text-gray-400">Loading...</div> : alerts.length === 0 ? (
        <div className="text-center py-12 text-gray-400 bg-white rounded-2xl border border-gray-100">
          <p>No alerts configured. Create one to get notified about metric changes.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map(a => (
            <div key={a.id} className={`bg-white rounded-2xl border p-5 ${a.isActive ? 'border-gray-100' : 'border-gray-100 opacity-60'}`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-gray-900">{a.name}</h3>
                    <span className="px-2 py-0.5 bg-orange-50 text-orange-700 text-xs rounded-full">{METRIC_LABELS[a.metricType]}</span>
                    {!a.isActive && <span className="px-2 py-0.5 bg-gray-100 text-gray-400 text-xs rounded-full">Inactive</span>}
                  </div>
                  <p className="text-xs text-gray-600 mt-1">
                    {CONDITION_LABELS[a.condition]} <strong>{a.threshold}{a.condition.includes('PCT') ? '%' : ''}</strong> vs {COMPARE_LABELS[a.compareWith]?.toLowerCase()}
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {a.gscSiteUrl || a.ga4PropertyName || '—'} · Email: {a.notificationEmail}
                  </p>
                  {a.lastTriggeredAtUtc && (
                    <p className="text-xs text-orange-500 mt-0.5">Last triggered: {new Date(a.lastTriggeredAtUtc).toLocaleString()}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button onClick={() => loadTriggers(a.id)}
                    className="px-3 py-1.5 bg-gray-50 text-gray-600 rounded-lg text-xs hover:bg-gray-100">History</button>
                  <button onClick={() => handleEvaluate(a.id)} disabled={evaluating === a.id}
                    className="px-3 py-1.5 bg-orange-50 text-orange-700 rounded-lg text-xs hover:bg-orange-100 disabled:opacity-50">
                    {evaluating === a.id ? 'Checking...' : 'Check Now'}
                  </button>
                  <button onClick={() => handleDelete(a.id)}
                    className="px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-xs hover:bg-red-100">Delete</button>
                </div>
              </div>

              {triggers?.id === a.id && (
                <div className="mt-4 border-t border-gray-100 pt-4">
                  <h4 className="text-xs font-semibold text-gray-600 uppercase mb-2">Trigger History</h4>
                  {triggers.list.length === 0 ? <p className="text-xs text-gray-400">No triggers yet.</p> : (
                    <div className="space-y-1.5">
                      {triggers.list.slice(0, 5).map(t => (
                        <div key={t.id} className="bg-orange-50 rounded-lg px-3 py-2">
                          <p className="text-xs font-medium text-orange-800">{t.message}</p>
                          <p className="text-xs text-orange-600 mt-0.5">{new Date(t.triggeredAtUtc).toLocaleString()} · Email {t.emailSent ? 'sent ✓' : 'not sent'}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
