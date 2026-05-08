import { useState, useEffect } from 'react';
import api from '../../lib/axios';

interface LogEntry {
  id: string;
  userEmail: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  detail: string | null;
  occurredAtUtc: string;
}

const ACTION_COLORS: Record<string, string> = {
  'google.connect': 'bg-green-50 text-green-700',
  'google.disconnect': 'bg-red-50 text-red-600',
  'report.create': 'bg-blue-50 text-blue-700',
  'report.delete': 'bg-red-50 text-red-600',
  'report.run.now': 'bg-purple-50 text-purple-700',
};

export default function AuditLog() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const pageSize = 50;

  const load = async (p: number) => {
    setLoading(true);
    try {
      const res = await api.get('/marketing/audit-logs', { params: { page: p, pageSize } });
      setLogs(res.data.logs);
      setTotal(res.data.total);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(page); }, [page]);

  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{total} events total</p>
        <div className="flex items-center gap-2 text-sm">
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
            className="px-3 py-1 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40">← Prev</button>
          <span className="text-gray-500">Page {page} / {totalPages || 1}</span>
          <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
            className="px-3 py-1 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40">Next →</button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-10 text-gray-400">Loading...</div>
      ) : logs.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border border-gray-100 text-gray-400">
          No audit events yet.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Time</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">User</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Action</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {logs.map(log => (
                <tr key={log.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-400 whitespace-nowrap text-xs">
                    {new Date(log.occurredAtUtc).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-gray-600 text-xs">{log.userEmail ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${ACTION_COLORS[log.action] ?? 'bg-gray-100 text-gray-600'}`}>
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs max-w-xs truncate">{log.detail ?? log.entityId ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
