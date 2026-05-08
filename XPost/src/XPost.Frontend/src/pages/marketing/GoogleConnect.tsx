import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../lib/axios';

interface Connection {
  id: string;
  googleEmail: string;
  isActive: boolean;
  tokenExpired: boolean;
  tokenExpiresAtUtc: string;
  gscSiteCount: number;
  ga4PropertyCount: number;
  createdAt: string;
}

interface GscSite {
  id: string;
  googleConnectionId: string;
  siteUrl: string;
  siteType: string;
  permissionLevel: string;
  isActive: boolean;
  lastSyncedAtUtc: string | null;
}

interface Ga4Property {
  id: string;
  googleConnectionId: string;
  propertyId: string;
  propertyName: string;
  accountName: string;
  isActive: boolean;
  lastSyncedAtUtc: string | null;
}

export default function GoogleConnect() {
  const navigate = useNavigate();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [sites, setSites] = useState<GscSite[]>([]);
  const [properties, setProperties] = useState<Ga4Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const load = async () => {
    try {
      const [connRes, sitesRes, propsRes] = await Promise.all([
        api.get('/marketing/google/connections'),
        api.get('/marketing/gsc/sites'),
        api.get('/marketing/ga4/properties'),
      ]);
      setConnections(connRes.data);
      setSites(sitesRes.data);
      setProperties(propsRes.data);
      // auto-expand all connections
      const exp: Record<string, boolean> = {};
      connRes.data.forEach((c: Connection) => { exp[c.id] = true; });
      setExpanded(exp);
    } catch {
      toast.error('Failed to load connections');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleConnect = async () => {
    try {
      const res = await api.get('/marketing/google/auth-url');
      window.location.href = res.data.url;
    } catch {
      toast.error('Failed to get auth URL');
    }
  };

  const handleDisconnect = async (id: string) => {
    if (!confirm('Disconnect this Google account?')) return;
    try {
      await api.delete(`/marketing/google/${id}`);
      toast.success('Disconnected');
      load();
    } catch {
      toast.error('Failed to disconnect');
    }
  };

  const handleSyncSites = async (connectionId: string) => {
    setSyncing(connectionId);
    try {
      await api.post(`/marketing/gsc/sync-sites/${connectionId}`);
      await api.post(`/marketing/ga4/sync-properties/${connectionId}`);
      toast.success('Sites and properties synced');
      load();
    } catch {
      toast.error('Sync failed');
    } finally {
      setSyncing(null);
    }
  };

  const toggleExpand = (id: string) => {
    setExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-500">Connect your Google account to sync Search Console and Analytics data.</p>
        </div>
        <button
          onClick={handleConnect}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl shadow-sm hover:shadow-md text-sm font-medium transition-all"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          Connect Google Account
        </button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-400">Loading...</div>
      ) : connections.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-100">
          <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg viewBox="0 0 24 24" className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244" />
            </svg>
          </div>
          <p className="text-gray-500 text-sm">No Google accounts connected yet.</p>
          <button onClick={handleConnect} className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">
            Connect your first account
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {connections.map(conn => {
            const connSites = sites.filter(s => s.googleConnectionId === conn.id);
            const connProps = properties.filter(p => p.googleConnectionId === conn.id);
            const isExpanded = expanded[conn.id] ?? true;

            return (
              <div key={conn.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                {/* Connection header */}
                <div className="p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-500 to-green-500 flex items-center justify-center text-white font-bold uppercase shrink-0">
                      {conn.googleEmail.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 truncate">{conn.googleEmail}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {conn.gscSiteCount} GSC site{conn.gscSiteCount !== 1 ? 's' : ''}
                        {' · '}
                        {conn.ga4PropertyCount} GA4 propert{conn.ga4PropertyCount !== 1 ? 'ies' : 'y'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!conn.isActive ? (
                      <span className="px-2 py-0.5 bg-red-50 text-red-600 text-xs rounded-full font-medium">Revoked</span>
                    ) : conn.tokenExpired ? (
                      <span className="px-2 py-0.5 bg-orange-50 text-orange-600 text-xs rounded-full font-medium">Token Expired</span>
                    ) : (
                      <span className="px-2 py-0.5 bg-green-50 text-green-700 text-xs rounded-full font-medium">Active</span>
                    )}
                    {conn.tokenExpired && (
                      <button onClick={handleConnect}
                        className="px-3 py-1.5 bg-orange-50 text-orange-700 rounded-lg text-xs font-medium hover:bg-orange-100">
                        Reconnect
                      </button>
                    )}
                    <button
                      onClick={() => handleSyncSites(conn.id)}
                      disabled={syncing === conn.id || !conn.isActive}
                      className="px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium hover:bg-blue-100 disabled:opacity-50"
                    >
                      {syncing === conn.id ? 'Syncing...' : 'Sync Data'}
                    </button>
                    <button
                      onClick={() => handleDisconnect(conn.id)}
                      className="px-3 py-1.5 bg-red-50 text-red-600 rounded-lg text-xs font-medium hover:bg-red-100"
                    >
                      Disconnect
                    </button>
                    <button
                      onClick={() => toggleExpand(conn.id)}
                      className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors"
                      title={isExpanded ? 'Collapse' : 'Expand'}
                    >
                      <svg className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Expanded property list */}
                {isExpanded && (connSites.length > 0 || connProps.length > 0) && (
                  <div className="border-t border-gray-50 px-5 py-4 space-y-4">
                    {/* GSC Sites */}
                    {connSites.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                          Search Console Sites
                        </p>
                        <div className="space-y-1.5">
                          {connSites.map(site => (
                            <button
                              key={site.id}
                              onClick={() => navigate(`/marketing/gsc?siteId=${site.id}`)}
                              className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-blue-50 group transition-colors text-left"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-7 h-7 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                                  <svg className="w-3.5 h-3.5 text-blue-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 15.803M10.5 7.5v6m3-3h-6" />
                                  </svg>
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-gray-800 truncate group-hover:text-blue-700">{site.siteUrl}</p>
                                  <p className="text-xs text-gray-400">
                                    {site.permissionLevel}
                                    {site.lastSyncedAtUtc && ` · Synced ${new Date(site.lastSyncedAtUtc).toLocaleDateString()}`}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {!site.isActive && (
                                  <span className="px-1.5 py-0.5 bg-red-50 text-red-500 text-xs rounded-full">Inactive</span>
                                )}
                                <svg className="w-4 h-4 text-gray-300 group-hover:text-blue-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                </svg>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* GA4 Properties */}
                    {connProps.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                          Google Analytics 4 Properties
                        </p>
                        <div className="space-y-1.5">
                          {connProps.map(prop => (
                            <button
                              key={prop.id}
                              onClick={() => navigate(`/marketing/ga4?propertyId=${prop.id}`)}
                              className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-green-50 group transition-colors text-left"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-7 h-7 rounded-lg bg-green-100 flex items-center justify-center shrink-0">
                                  <svg className="w-3.5 h-3.5 text-green-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                                  </svg>
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-gray-800 truncate group-hover:text-green-700">{prop.propertyName}</p>
                                  <p className="text-xs text-gray-400">
                                    {prop.accountName}
                                    {prop.lastSyncedAtUtc && ` · Synced ${new Date(prop.lastSyncedAtUtc).toLocaleDateString()}`}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {!prop.isActive && (
                                  <span className="px-1.5 py-0.5 bg-red-50 text-red-500 text-xs rounded-full">Inactive</span>
                                )}
                                <svg className="w-4 h-4 text-gray-300 group-hover:text-green-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                </svg>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Empty state when expanded but no data synced */}
                {isExpanded && connSites.length === 0 && connProps.length === 0 && (
                  <div className="border-t border-gray-50 px-5 py-4 text-center text-sm text-gray-400">
                    No sites or properties synced yet. Click <strong>Sync Data</strong> to import.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="bg-blue-50 rounded-xl p-4 text-sm text-blue-800">
        <strong>Hướng dẫn kết nối Google:</strong>
        <ol className="mt-2 space-y-1 list-decimal list-inside text-blue-700">
          <li>Nhấn <strong>Connect Google Account</strong> và đăng nhập bằng tài khoản Google có quyền quản lý Search Console hoặc GA4</li>
          <li>Sau khi kết nối thành công, nhấn <strong>Sync Data</strong> để tải danh sách sites và properties về hệ thống</li>
          <li>Dữ liệu metrics sẽ được đồng bộ tự động mỗi 6 giờ — bạn cũng có thể sync thủ công từ trang báo cáo</li>
          <li>Click vào site hoặc property bất kỳ để xem báo cáo chi tiết</li>
        </ol>
      </div>
    </div>
  );
}
