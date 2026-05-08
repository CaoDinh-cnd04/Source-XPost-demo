import { useState, useEffect, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import api from '../../lib/axios';
import { getReportingTimezone } from '../../lib/userTimezone';

interface Schedule {
  id: string; name: string; reportType: string; frequency: string;
  dayOfWeek: number | null; dayOfMonth: number | null; sendHour: number; sendMinute: number;
  timezone: string; language: string; format: string;
  onlyWhenVariation: boolean; sections: string | null;
  recipients: string; isActive: boolean;
  lastRunAtUtc: string | null; nextRunAtUtc: string | null;
  gscSiteUrl: string | null; ga4PropertyName: string | null; createdAt: string;
}
interface Execution { id: string; startedAtUtc: string; completedAtUtc: string | null; status: string; errorMessage: string | null; recipientsCount: number | null; }
interface GscSite { id: string; siteUrl: string; }
interface Ga4Property { id: string; propertyName: string; }

type FormState = {
  name: string; reportType: string; gscSiteId: string; ga4PropertyId: string;
  frequency: string; dayOfWeek: number; dayOfMonth: number; sendHour: number; sendMinute: number;
  timezone: string; language: string; format: string;
  onlyWhenVariation: boolean; sections: string[]; recipients: string; isActive: boolean;
};

const FREQ_LABELS: Record<string, string> = { DAILY: 'Hàng ngày', WEEKLY: 'Hàng tuần', MONTHLY: 'Hàng tháng' };
const TYPE_LABELS: Record<string, string> = { GSC: 'Search Console', GA4: 'Analytics 4', COMBINED: 'Kết hợp' };
const TYPE_COLORS: Record<string, string> = { GSC: 'bg-blue-50 text-blue-700', GA4: 'bg-green-50 text-green-700', COMBINED: 'bg-purple-50 text-purple-700' };
const DOW_LABELS: [number, string][] = [[1,'Thứ 2'],[2,'Thứ 3'],[3,'Thứ 4'],[4,'Thứ 5'],[5,'Thứ 6'],[6,'Thứ 7'],[7,'Chủ nhật']];
const TIMEZONES = ['UTC','Asia/Ho_Chi_Minh','Asia/Bangkok','Asia/Singapore','Asia/Tokyo','Europe/London','America/New_York'];

function timezoneChoicesForUi(): string[] {
  try {
    const u = getReportingTimezone();
    if (u && !TIMEZONES.includes(u)) return [u, ...TIMEZONES];
  } catch { /* ignore */ }
  return [...TIMEZONES];
}

const GSC_SECTIONS = [
  { key: 'gsc_overview',           label: 'Tổng quan hiệu suất',              desc: 'Clicks, Impressions, CTR, Vị trí trung bình theo thời gian' },
  { key: 'gsc_keywords',           label: 'Top từ khoá',                       desc: 'Các từ khoá mang lại nhiều lưu lượng nhất' },
  { key: 'gsc_pages',              label: 'Top trang (GSC)',                    desc: 'Các trang có hiệu suất cao nhất theo Search Console' },
  { key: 'gsc_declining_queries',  label: 'Từ khoá giảm thứ hạng',            desc: 'Các từ khoá đang tụt hạng so với kỳ trước' },
  { key: 'gsc_ctr_opportunities',  label: 'Cơ hội CTR thấp',                  desc: 'Từ khoá/trang có nhiều hiển thị nhưng CTR thấp — cơ hội cải thiện snippet' },
  { key: 'gsc_seo_insights',       label: 'Khuyến nghị SEO',                   desc: 'Phát hiện tự động: nội dung yếu, trang không index, cơ hội tối ưu' },
  { key: 'gsc_index_overview',     label: 'Tổng quan Index Coverage',          desc: 'Tỷ lệ trang được index, xu hướng theo ngày' },
  { key: 'gsc_index_not_indexed',  label: 'URL chưa được Index',               desc: 'Danh sách lý do không index và số trang bị ảnh hưởng' },
  { key: 'gsc_sitemaps',           label: 'Sitemap',                           desc: 'Trạng thái sitemap, số URL đã nộp và lỗi' },
];
const GA4_SECTIONS = [
  { key: 'ga4_overview',           label: 'Tổng quan lưu lượng',              desc: 'Sessions, Users, Pageviews, Bounce Rate, CVR' },
  { key: 'ga4_new_vs_returning',   label: 'Người dùng mới & quay lại',        desc: 'So sánh tỷ lệ new users vs returning users' },
  { key: 'ga4_pages',              label: 'Top trang',                         desc: 'Các trang được xem nhiều nhất (views, time on page)' },
  { key: 'ga4_landing_pages',      label: 'Trang đích (Landing Pages)',        desc: 'Trang mà người dùng vào đầu tiên trong phiên, tỷ lệ thoát' },
  { key: 'ga4_channels',           label: 'Kênh thu hút',                      desc: 'Organic, Direct, Referral, Social, Email, Paid...' },
  { key: 'ga4_traffic_sources',    label: 'Nguồn & Phương tiện',              desc: 'Source/Medium chi tiết, so sánh kênh theo sessions & conversions' },
  { key: 'ga4_conversions',        label: 'Chuyển đổi (Conversions)',          desc: 'Số lần hoàn thành mục tiêu, tỷ lệ chuyển đổi theo kênh/trang' },
  { key: 'ga4_events',             label: 'Top sự kiện',                       desc: 'Các sự kiện được kích hoạt nhiều nhất (click, scroll, form_submit...)' },
  { key: 'ga4_countries',          label: 'Quốc gia hàng đầu',               desc: 'Phân bổ người dùng theo quốc gia' },
  { key: 'ga4_devices',            label: 'Thiết bị',                          desc: 'Desktop, Mobile, Tablet — sessions & tỷ lệ chuyển đổi' },
  { key: 'ga4_engagement',         label: 'Thời gian & Tương tác',            desc: 'Avg. engagement time, engaged sessions, pages/session' },
  { key: 'ga4_technology',         label: 'Trình duyệt & Hệ điều hành',       desc: 'Browser, OS, screen resolution' },
];

const ALL_SECTIONS = [...GSC_SECTIONS.map(s => s.key), ...GA4_SECTIONS.map(s => s.key)];

const defaultForm = (): FormState => ({
  name: '', reportType: 'COMBINED', gscSiteId: '', ga4PropertyId: '',
  frequency: 'WEEKLY', dayOfWeek: 1, dayOfMonth: 1, sendHour: 8, sendMinute: 0,
  timezone: getReportingTimezone(), language: 'vi', format: 'EMAIL',
  onlyWhenVariation: false, sections: ALL_SECTIONS,
  recipients: '', isActive: true,
});

function getTzOffsetHours(tz: string): number {
  try {
    const d = new Date();
    const utc = new Date(d.toLocaleString('en-US', { timeZone: 'UTC' }));
    const local = new Date(d.toLocaleString('en-US', { timeZone: tz }));
    return Math.round((local.getTime() - utc.getTime()) / 3600000);
  } catch { return 0; }
}
function utcHourToLocal(utcHour: number, tz: string): number {
  return ((utcHour + getTzOffsetHours(tz)) % 24 + 24) % 24;
}
function localHourToUtc(localHour: number, tz: string): number {
  return ((localHour - getTzOffsetHours(tz)) % 24 + 24) % 24;
}

function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function fmtDay(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function ReportSchedules() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [sites, setSites] = useState<GscSite[]>([]);
  const [props, setProps] = useState<Ga4Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [panel, setPanel] = useState<'none' | 'create' | 'edit'>('none');
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(defaultForm());
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [executions, setExecutions] = useState<{ id: string; list: Execution[] } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [firstSend, setFirstSend] = useState<'TODAY' | 'TOMORROW'>('TOMORROW');
  const [firstSendHour, setFirstSendHour] = useState<number>(0);
  const [firstSendMinute, setFirstSendMinute] = useState<number>(0);
  const [recipientInput, setRecipientInput] = useState('');

  const { currentLocalHour, currentLocalMinute } = useMemo(() => {
    try {
      const now = new Date();
      const h = parseInt(new Intl.DateTimeFormat('en-US', { timeZone: form.timezone, hour: 'numeric', hour12: false }).format(now));
      const m = parseInt(new Intl.DateTimeFormat('en-US', { timeZone: form.timezone, minute: 'numeric' }).format(now));
      return { currentLocalHour: h === 24 ? 0 : h, currentLocalMinute: isNaN(m) ? 0 : m };
    } catch {
      const now = new Date();
      return { currentLocalHour: now.getUTCHours(), currentLocalMinute: now.getUTCMinutes() };
    }
  }, [form.timezone]);

  // Available times today: full hours strictly after current hour, or current hour with future minutes
  const todayAvailableTimes = useMemo(() => {
    const times: { h: number; m: number }[] = [];
    for (let h = currentLocalHour; h < 24; h++) {
      const minStart = h === currentLocalHour ? Math.ceil((currentLocalMinute + 1) / 5) * 5 : 0;
      for (let m = minStart; m < 60; m += 5) {
        times.push({ h, m });
      }
    }
    return times;
  }, [currentLocalHour, currentLocalMinute]);

  const load = useCallback(async () => {
    try {
      const [sRes, siteRes, propRes] = await Promise.all([
        api.get('/marketing/reports'),
        api.get('/marketing/gsc/sites'),
        api.get('/marketing/ga4/properties'),
      ]);
      setSchedules(sRes.data);
      setSites(siteRes.data);
      setProps(propRes.data);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setForm(defaultForm());
    setEditId(null);
    setExecutions(null);
    setRecipientInput('');
    setPanel('create');
  };

  const openEdit = (s: Schedule) => {
    const secs = s.sections ? s.sections.split(',').map(x => x.trim()).filter(Boolean) : ALL_SECTIONS;
    setForm({
      name: s.name, reportType: s.reportType,
      gscSiteId: sites.find(x => x.siteUrl === s.gscSiteUrl)?.id ?? '',
      ga4PropertyId: props.find(x => x.propertyName === s.ga4PropertyName)?.id ?? '',
      frequency: s.frequency, dayOfWeek: s.dayOfWeek ?? 1, dayOfMonth: s.dayOfMonth ?? 1,
      sendHour: utcHourToLocal(s.sendHour ?? 8, s.timezone), sendMinute: s.sendMinute ?? 0,
      timezone: s.timezone, language: s.language,
      format: s.format, onlyWhenVariation: s.onlyWhenVariation, sections: secs,
      recipients: s.recipients, isActive: s.isActive,
    });
    setEditId(s.id);
    setExecutions(null);

    // Tự động chọn Hôm nay/Ngày mai dựa vào nextRunAtUtc
    if (s.nextRunAtUtc) {
      try {
        const todayLocal = new Intl.DateTimeFormat('en-CA', { timeZone: s.timezone }).format(new Date());
        const nextLocal = new Intl.DateTimeFormat('en-CA', { timeZone: s.timezone }).format(new Date(s.nextRunAtUtc));
        if (nextLocal === todayLocal) {
          const nextDate = new Date(s.nextRunAtUtc);
          const nextUtcHour = nextDate.getUTCHours();
          setFirstSend('TODAY');
          setFirstSendHour(utcHourToLocal(nextUtcHour, s.timezone));
          setFirstSendMinute(nextDate.getUTCMinutes());
        } else {
          setFirstSend('TOMORROW');
        }
      } catch {
        setFirstSend('TOMORROW');
      }
    } else {
      setFirstSend('TOMORROW');
    }

    setPanel('edit');
  };

  const closePanel = () => { setPanel('none'); setEditId(null); setRecipientInput(''); };

  const recipientChips = useMemo(
    () => form.recipients.split(',').map(e => e.trim()).filter(Boolean),
    [form.recipients],
  );

  const addRecipient = (raw: string) => {
    const email = raw.trim().toLowerCase();
    if (!email || !email.includes('@')) return;
    if (recipientChips.includes(email)) { setRecipientInput(''); return; }
    setForm(f => ({ ...f, recipients: [...recipientChips, email].join(', ') }));
    setRecipientInput('');
  };

  const removeRecipient = (email: string) => {
    setForm(f => ({ ...f, recipients: recipientChips.filter(e => e !== email).join(', ') }));
  };

  const toggleSection = (key: string) => {
    setForm(f => ({
      ...f,
      sections: f.sections.includes(key) ? f.sections.filter(k => k !== key) : [...f.sections, key],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const body = {
      ...form,
      sendHour: localHourToUtc(form.sendHour, form.timezone), // convert local → UTC trước khi gửi
      gscSiteId: ['GSC', 'COMBINED'].includes(form.reportType) ? (form.gscSiteId || null) : null,
      ga4PropertyId: ['GA4', 'COMBINED'].includes(form.reportType) ? (form.ga4PropertyId || null) : null,
      dayOfWeek: form.frequency === 'WEEKLY' ? form.dayOfWeek : null,
      dayOfMonth: form.frequency === 'MONTHLY' ? form.dayOfMonth : null,
      sections: form.sections.length > 0 && form.sections.length < ALL_SECTIONS.length
        ? form.sections.join(',')
        : null,
      firstSendToday: firstSend === 'TODAY',
      firstSendLocalHour: firstSend === 'TODAY' ? firstSendHour : null,
      firstSendLocalMinute: firstSend === 'TODAY' ? firstSendMinute : null,
    };
    try {
      if (panel === 'edit' && editId) {
        await api.put(`/marketing/reports/${editId}`, body);
        toast.success('Đã cập nhật lịch báo cáo');
      } else {
        await api.post('/marketing/reports', body);
        toast.success('Đã tạo lịch báo cáo');
      }
      closePanel();
      load();
    } catch { toast.error('Thao tác thất bại'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/marketing/reports/${id}`);
      toast.success('Đã xóa');
      setConfirmDelete(null);
      if (editId === id) closePanel();
      load();
    } catch { toast.error('Xóa thất bại'); }
  };

  const handleRunNow = async (id: string) => {
    setRunning(id);
    try {
      await api.post(`/marketing/reports/${id}/run`);
      toast.success('Báo cáo đang được gửi!');
      load();
    } catch { toast.error('Gửi thất bại'); }
    finally { setRunning(null); }
  };

  const handleDownloadPdf = async (id: string, name: string) => {
    try {
      const res = await api.get(`/marketing/reports/${id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a'); a.href = url; a.download = `${name}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch { toast.error('Tải PDF thất bại'); }
  };

  const loadExecutions = async (id: string) => {
    if (executions?.id === id) { setExecutions(null); return; }
    const res = await api.get(`/marketing/reports/${id}/executions`);
    setExecutions({ id, list: res.data });
  };

  const handleRetry = async (scheduleId: string, executionId: string) => {
    setRetrying(executionId);
    try {
      await api.post(`/marketing/reports/${scheduleId}/run`);
      toast.success('Đang gửi lại báo cáo!');
      const res = await api.get(`/marketing/reports/${scheduleId}/executions`);
      setExecutions({ id: scheduleId, list: res.data });
      load();
    } catch { toast.error('Gửi lại thất bại'); }
    finally { setRetrying(null); }
  };

  const handlePreview = async () => {
    if (!editId) return;
    setPreviewing(true);
    try {
      const res = await api.get(`/marketing/reports/${editId}/preview`);
      setPreviewHtml(res.data);
    } catch { toast.error('Không thể tạo preview'); }
    finally { setPreviewing(false); }
  };

  const relevantSections = form.reportType === 'GSC' ? GSC_SECTIONS
    : form.reportType === 'GA4' ? GA4_SECTIONS
    : [...GSC_SECTIONS, ...GA4_SECTIONS];

  return (
    <div className="flex gap-6 min-h-[600px]">
      {/* ── LEFT: List ── */}
      <div className={`flex flex-col gap-4 transition-all duration-300 ${panel !== 'none' ? 'w-[45%] min-w-[320px]' : 'w-full'}`}>
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-500 mt-0.5">{schedules.length} lịch đã tạo</p>
          </div>
          <button onClick={openCreate}
            className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 flex items-center gap-2 shadow-sm">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            Tạo lịch mới
          </button>
        </div>

        {/* List */}
        {loading ? (
          <div className="flex-1 flex items-center justify-center text-gray-400 text-sm py-16">Đang tải...</div>
        ) : schedules.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 py-16 bg-white rounded-2xl border border-dashed border-gray-200">
            <svg className="w-10 h-10 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
            <p className="text-gray-400 text-sm">Chưa có lịch báo cáo nào</p>
            <button onClick={openCreate} className="text-blue-600 text-sm font-medium hover:underline">+ Tạo lịch đầu tiên</button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {schedules.map(s => {
              const isSelected = editId === s.id;
              return (
                <div key={s.id} className={`bg-white rounded-2xl border transition-all ${isSelected ? 'border-blue-300 shadow-md ring-1 ring-blue-200' : 'border-gray-100 hover:border-gray-200 hover:shadow-sm'}`}>
                  {/* Card header */}
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <h3 className="font-semibold text-gray-900 text-sm truncate">{s.name}</h3>
                          <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-full ${TYPE_COLORS[s.reportType] ?? 'bg-gray-100 text-gray-600'}`}>
                            {TYPE_LABELS[s.reportType] ?? s.reportType}
                          </span>
                          <span className="px-2 py-0.5 bg-gray-100 text-gray-500 text-[10px] font-semibold rounded-full">
                            {FREQ_LABELS[s.frequency] ?? s.frequency}
                          </span>
                          {!s.isActive && <span className="px-2 py-0.5 bg-red-50 text-red-400 text-[10px] font-semibold rounded-full">Tạm dừng</span>}
                        </div>

                        <div className="text-xs text-gray-500 space-y-0.5">
                          {s.gscSiteUrl && <p className="truncate">🔍 {s.gscSiteUrl}</p>}
                          {s.ga4PropertyName && <p className="truncate">📈 {s.ga4PropertyName}</p>}
                          <p>✉️ {s.recipients.split(',').length} người nhận</p>
                          <p className="text-gray-400">
                            {s.lastRunAtUtc ? `Gửi lần cuối: ${fmtDate(s.lastRunAtUtc)}` : 'Chưa gửi lần nào'}
                            {s.nextRunAtUtc && <span className="ml-2 text-blue-500">· Tiếp: {fmtDay(s.nextRunAtUtc)}</span>}
                          </p>
                        </div>
                      </div>

                      {/* Status dot */}
                      <div className={`w-2 h-2 rounded-full flex-shrink-0 mt-1.5 ${s.isActive ? 'bg-green-400' : 'bg-gray-300'}`} title={s.isActive ? 'Đang hoạt động' : 'Tạm dừng'} />
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5 mt-3 flex-wrap">
                      <button onClick={() => openEdit(s)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-50 text-gray-600 text-xs hover:bg-gray-100 font-medium">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                        Chỉnh sửa
                      </button>
                      <button onClick={() => loadExecutions(s.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-gray-50 text-gray-600 text-xs hover:bg-gray-100">
                        Lịch sử
                      </button>
                      <button onClick={() => handleDownloadPdf(s.id, s.name)}
                        className="px-2.5 py-1.5 rounded-lg bg-purple-50 text-purple-700 text-xs hover:bg-purple-100">
                        PDF
                      </button>
                      <button onClick={() => handleRunNow(s.id)} disabled={running === s.id}
                        className="px-2.5 py-1.5 rounded-lg bg-green-50 text-green-700 text-xs hover:bg-green-100 disabled:opacity-50">
                        {running === s.id ? 'Đang gửi...' : 'Gửi ngay'}
                      </button>
                      <button onClick={() => setConfirmDelete(s.id)}
                        className="ml-auto px-2.5 py-1.5 rounded-lg bg-red-50 text-red-500 text-xs hover:bg-red-100">
                        Xóa
                      </button>
                    </div>
                  </div>

                  {/* Executions */}
                  {executions?.id === s.id && (
                    <div className="border-t border-gray-100 px-4 py-3">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Lịch sử gửi</p>
                      {executions.list.length === 0 ? <p className="text-xs text-gray-400">Chưa có lần gửi nào.</p> : (
                        <div className="space-y-1.5">
                          {executions.list.slice(0, 8).map(e => (
                            <div key={e.id} className="flex items-center gap-2 text-xs flex-wrap">
                              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${e.status === 'COMPLETED' ? 'bg-green-500' : e.status === 'FAILED' ? 'bg-red-500' : 'bg-yellow-400'}`} />
                              <span className="text-gray-500">{fmtDate(e.startedAtUtc)}</span>
                              <span className={`font-medium ${e.status === 'COMPLETED' ? 'text-green-600' : e.status === 'FAILED' ? 'text-red-500' : 'text-yellow-600'}`}>{e.status}</span>
                              {e.recipientsCount != null && <span className="text-gray-400">{e.recipientsCount} người nhận</span>}
                              {e.errorMessage && <span className="text-red-400 truncate max-w-[140px]" title={e.errorMessage}>{e.errorMessage}</span>}
                              {e.status === 'FAILED' && (
                                <button
                                  onClick={() => handleRetry(s.id, e.id)}
                                  disabled={retrying === e.id}
                                  className="ml-auto px-2 py-0.5 rounded bg-orange-50 text-orange-600 hover:bg-orange-100 disabled:opacity-50 font-medium"
                                >
                                  {retrying === e.id ? 'Đang gửi...' : '↺ Thử lại'}
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── RIGHT: Form Panel ── */}
      {panel !== 'none' && (
        <div className="flex-1 min-w-0">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm sticky top-4">
            {/* Panel header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900">
                {panel === 'create' ? 'Tạo lịch báo cáo mới' : 'Chỉnh sửa lịch báo cáo'}
              </h3>
              <button onClick={closePanel} className="w-7 h-7 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5 max-h-[calc(100vh-200px)] overflow-y-auto">
              {/* ── Tên & Loại ── */}
              <fieldset className="space-y-3">
                <legend className="text-xs font-bold text-gray-400 uppercase tracking-wider pb-1 border-b border-gray-100 w-full">Thông tin chung</legend>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Tên báo cáo <span className="text-red-500">*</span></label>
                  <input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200"
                    placeholder="VD: Báo cáo SEO hàng tuần" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Loại báo cáo</label>
                    <select value={form.reportType} onChange={e => {
                      const t = e.target.value;
                      const newSecs = t === 'GSC' ? GSC_SECTIONS.map(s => s.key) : t === 'GA4' ? GA4_SECTIONS.map(s => s.key) : ALL_SECTIONS;
                      setForm(f => ({ ...f, reportType: t, sections: newSecs }));
                    }} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                      {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Ngôn ngữ</label>
                    <select value={form.language} onChange={e => setForm(f => ({ ...f, language: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                      <option value="vi">Tiếng Việt</option>
                      <option value="en">English</option>
                    </select>
                  </div>
                </div>
              </fieldset>

              {/* ── Nguồn dữ liệu ── */}
              <fieldset className="space-y-3">
                <legend className="text-xs font-bold text-gray-400 uppercase tracking-wider pb-1 border-b border-gray-100 w-full">Nguồn dữ liệu</legend>
                {(form.reportType === 'GSC' || form.reportType === 'COMBINED') && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">GSC Site</label>
                    <select value={form.gscSiteId} onChange={e => setForm(f => ({ ...f, gscSiteId: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                      <option value="">Chọn site...</option>
                      {sites.map(s => <option key={s.id} value={s.id}>{s.siteUrl}</option>)}
                    </select>
                  </div>
                )}
                {(form.reportType === 'GA4' || form.reportType === 'COMBINED') && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">GA4 Property</label>
                    <select value={form.ga4PropertyId} onChange={e => setForm(f => ({ ...f, ga4PropertyId: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                      <option value="">Chọn property...</option>
                      {props.map(p => <option key={p.id} value={p.id}>{p.propertyName}</option>)}
                    </select>
                  </div>
                )}
              </fieldset>

              {/* ── Danh mục báo cáo ── */}
              <fieldset className="space-y-3">
                <legend className="text-xs font-bold text-gray-400 uppercase tracking-wider pb-1 border-b border-gray-100 w-full flex items-center justify-between">
                  <span>Danh mục muốn báo cáo</span>
                  <div className="flex gap-2 font-normal normal-case tracking-normal">
                    <button type="button" onClick={() => setForm(f => ({ ...f, sections: relevantSections.map(s => s.key) }))}
                      className="text-blue-600 hover:underline text-[10px]">Tất cả</button>
                    <span className="text-gray-300">|</span>
                    <button type="button" onClick={() => setForm(f => ({ ...f, sections: [] }))}
                      className="text-gray-400 hover:underline text-[10px]">Bỏ chọn</button>
                  </div>
                </legend>

                {/* GSC sections */}
                {(form.reportType === 'GSC' || form.reportType === 'COMBINED') && (
                  <div className="space-y-1.5">
                    {form.reportType === 'COMBINED' && (
                      <div className="flex items-center justify-between mb-1">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-700">
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                          Search Console
                        </span>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setForm(f => ({ ...f, sections: [...new Set([...f.sections, ...GSC_SECTIONS.map(s => s.key)])] }))}
                            className="text-blue-500 hover:underline text-[10px]">Tất cả</button>
                          <span className="text-gray-300">|</span>
                          <button type="button" onClick={() => setForm(f => ({ ...f, sections: f.sections.filter(k => !GSC_SECTIONS.map(s => s.key).includes(k)) }))}
                            className="text-gray-400 hover:underline text-[10px]">Bỏ chọn</button>
                        </div>
                      </div>
                    )}
                    {GSC_SECTIONS.map(sec => (
                      <label key={sec.key} className={`flex items-start gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${form.sections.includes(sec.key) ? 'border-blue-200 bg-blue-50' : 'border-gray-100 bg-gray-50 hover:bg-gray-100'}`}>
                        <input type="checkbox" checked={form.sections.includes(sec.key)} onChange={() => toggleSection(sec.key)}
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm text-gray-800 font-medium leading-snug">{sec.label}</p>
                          <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">{sec.desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}

                {/* GA4 sections */}
                {(form.reportType === 'GA4' || form.reportType === 'COMBINED') && (
                  <div className="space-y-1.5">
                    {form.reportType === 'COMBINED' && (
                      <div className="flex items-center justify-between mb-1 mt-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-green-700">
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                          Analytics 4
                        </span>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setForm(f => ({ ...f, sections: [...new Set([...f.sections, ...GA4_SECTIONS.map(s => s.key)])] }))}
                            className="text-green-600 hover:underline text-[10px]">Tất cả</button>
                          <span className="text-gray-300">|</span>
                          <button type="button" onClick={() => setForm(f => ({ ...f, sections: f.sections.filter(k => !GA4_SECTIONS.map(s => s.key).includes(k)) }))}
                            className="text-gray-400 hover:underline text-[10px]">Bỏ chọn</button>
                        </div>
                      </div>
                    )}
                    {GA4_SECTIONS.map(sec => (
                      <label key={sec.key} className={`flex items-start gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${form.sections.includes(sec.key) ? 'border-green-200 bg-green-50' : 'border-gray-100 bg-gray-50 hover:bg-gray-100'}`}>
                        <input type="checkbox" checked={form.sections.includes(sec.key)} onChange={() => toggleSection(sec.key)}
                          className="w-4 h-4 text-green-600 rounded border-gray-300 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm text-gray-800 font-medium leading-snug">{sec.label}</p>
                          <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">{sec.desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>

              {/* ── Lịch gửi ── */}
              <fieldset className="space-y-3">
                <legend className="text-xs font-bold text-gray-400 uppercase tracking-wider pb-1 border-b border-gray-100 w-full">Lịch gửi</legend>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Tần suất</label>
                    <select value={form.frequency} onChange={e => setForm(f => ({ ...f, frequency: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                      {Object.entries(FREQ_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Giờ gửi <span className="text-gray-400">(UTC{getTzOffsetHours(form.timezone) >= 0 ? '+' : ''}{getTzOffsetHours(form.timezone)})</span>
                    </label>
                    <div className="flex gap-1.5">
                      <select value={form.sendHour} onChange={e => setForm(f => ({ ...f, sendHour: +e.target.value }))}
                        className="flex-1 px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                        {Array.from({ length: 24 }, (_, i) => (
                          <option key={i} value={i}>{String(i).padStart(2,'0')}h</option>
                        ))}
                      </select>
                      <select value={form.sendMinute} onChange={e => setForm(f => ({ ...f, sendMinute: +e.target.value }))}
                        className="w-20 px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                        {Array.from({ length: 60 }, (_, i) => (
                          <option key={i} value={i}>{String(i).padStart(2,'0')}p</option>
                        ))}
                      </select>
                    </div>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      → UTC {String(localHourToUtc(form.sendHour, form.timezone)).padStart(2,'0')}:{String(form.sendMinute).padStart(2,'0')}
                    </p>
                  </div>
                </div>
                {form.frequency === 'WEEKLY' && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Ngày trong tuần</label>
                    <select value={form.dayOfWeek} onChange={e => setForm(f => ({ ...f, dayOfWeek: +e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                      {DOW_LABELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                )}
                {form.frequency === 'MONTHLY' && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Ngày trong tháng</label>
                    <select value={form.dayOfMonth} onChange={e => setForm(f => ({ ...f, dayOfMonth: +e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                      {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>Ngày {d}</option>)}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Timezone</label>
                  <select value={form.timezone} onChange={e => setForm(f => ({ ...f, timezone: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                    {timezoneChoicesForUi().map(tz => <option key={tz} value={tz}>{tz}</option>)}
                  </select>
                </div>

                <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 space-y-2">
                    <label className="block text-xs font-semibold text-blue-700 mb-1">
                      {panel === 'create' ? 'Gửi lần đầu vào lúc nào?' : 'Cập nhật lần gửi tiếp theo?'}
                    </label>
                    <div className="flex gap-2">
                      <button type="button"
                        onClick={() => setFirstSend('TOMORROW')}
                        className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${firstSend === 'TOMORROW' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                        Ngày mai {String(form.sendHour).padStart(2,'0')}:{String(form.sendMinute).padStart(2,'0')} ({form.timezone.split('/').pop()})
                      </button>
                      <button type="button"
                        onClick={() => {
                          const first = todayAvailableTimes[0];
                          if (first) { setFirstSendHour(first.h); setFirstSendMinute(first.m); }
                          setFirstSend('TODAY');
                        }}
                        disabled={todayAvailableTimes.length === 0}
                        className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${firstSend === 'TODAY' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
                        Hôm nay
                      </button>
                    </div>
                    {firstSend === 'TODAY' && todayAvailableTimes.length > 0 && (
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Giờ gửi hôm nay ({form.timezone}, hiện tại {String(currentLocalHour).padStart(2,'0')}:{String(currentLocalMinute).padStart(2,'0')})
                        </label>
                        <select
                          value={`${firstSendHour}:${firstSendMinute}`}
                          onChange={e => {
                            const [h, m] = e.target.value.split(':').map(Number);
                            setFirstSendHour(h);
                            setFirstSendMinute(m);
                          }}
                          className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-400">
                          {todayAvailableTimes.map(({ h, m }) => (
                            <option key={`${h}:${m}`} value={`${h}:${m}`}>
                              {String(h).padStart(2,'0')}:{String(m).padStart(2,'0')} ({form.timezone})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {firstSend === 'TODAY' && todayAvailableTimes.length === 0 && (
                      <p className="text-xs text-amber-600">Không còn thời gian nào trong hôm nay, sẽ gửi vào ngày mai.</p>
                    )}
                  </div>
              </fieldset>

              {/* ── Gửi & Format ── */}
              <fieldset className="space-y-3">
                <legend className="text-xs font-bold text-gray-400 uppercase tracking-wider pb-1 border-b border-gray-100 w-full">Định dạng & Người nhận</legend>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Định dạng</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[['EMAIL', '✉️ Email HTML'], ['PDF', '📎 PDF đính kèm']].map(([val, label]) => (
                      <label key={val} className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${form.format === val ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-gray-200 hover:bg-gray-50'}`}>
                        <input type="radio" name="format" value={val} checked={form.format === val} onChange={() => setForm(f => ({ ...f, format: val }))} className="w-3.5 h-3.5" />
                        <span className="text-sm">{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Người nhận <span className="text-red-500">*</span>
                    <span className="text-gray-400 font-normal ml-1">(nhấn Enter hoặc dấu phẩy để thêm)</span>
                  </label>
                  {/* Email chip input */}
                  <div
                    className="min-h-[44px] w-full px-2 py-1.5 border border-gray-200 rounded-lg focus-within:border-blue-400 focus-within:ring-1 focus-within:ring-blue-200 flex flex-wrap gap-1.5 cursor-text"
                    onClick={e => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}
                  >
                    {recipientChips.map(email => (
                      <span key={email} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 bg-blue-50 text-blue-700 text-xs rounded-md border border-blue-200 max-w-full">
                        <span className="truncate max-w-[200px]">{email}</span>
                        <button
                          type="button"
                          onClick={e => { e.stopPropagation(); removeRecipient(email); }}
                          className="w-4 h-4 flex items-center justify-center rounded-full text-blue-400 hover:bg-blue-200 hover:text-blue-700 transition-colors shrink-0"
                          aria-label={`Xóa ${email}`}
                        >
                          <svg className="w-2.5 h-2.5" viewBox="0 0 10 10" fill="currentColor">
                            <path d="M6.414 5l2.293-2.293a1 1 0 00-1.414-1.414L5 3.586 2.707 1.293A1 1 0 001.293 2.707L3.586 5 1.293 7.293a1 1 0 101.414 1.414L5 6.414l2.293 2.293a1 1 0 001.414-1.414L6.414 5z"/>
                          </svg>
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={recipientInput}
                      onChange={e => setRecipientInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          addRecipient(recipientInput);
                        }
                        if (e.key === 'Backspace' && !recipientInput && recipientChips.length > 0) {
                          removeRecipient(recipientChips[recipientChips.length - 1]);
                        }
                      }}
                      onBlur={() => { if (recipientInput.trim()) addRecipient(recipientInput); }}
                      placeholder={recipientChips.length === 0 ? 'email@company.com' : 'Thêm email...'}
                      className="flex-1 min-w-[160px] text-sm outline-none bg-transparent py-0.5 text-gray-700 placeholder-gray-400"
                    />
                  </div>
                  {/* Hidden required input to trigger browser validation */}
                  <input
                    type="text"
                    required
                    value={form.recipients}
                    onChange={() => {}}
                    className="sr-only"
                    aria-hidden
                    tabIndex={-1}
                  />
                  {recipientChips.length > 0 && (
                    <p className="text-[11px] text-gray-400 mt-1">{recipientChips.length} người nhận</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.onlyWhenVariation} onChange={e => setForm(f => ({ ...f, onlyWhenVariation: e.target.checked }))}
                      className="w-4 h-4 text-blue-600 rounded" />
                    <span className="text-sm text-gray-700">Chỉ gửi khi có biến động &gt; 10%</span>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.isActive}
                    onClick={() => setForm(f => ({ ...f, isActive: !f.isActive }))}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${form.isActive ? 'bg-blue-500' : 'bg-gray-300'}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${form.isActive ? 'translate-x-5' : 'translate-x-0'}`}
                    />
                  </button>
                  <span className={`text-sm font-medium ${form.isActive ? 'text-blue-600' : 'text-gray-400'}`}>
                    {form.isActive ? 'Đang hoạt động' : 'Tạm dừng'}
                  </span>
                </div>
              </fieldset>

              {/* Buttons */}
              <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                {panel === 'edit' && editId && (
                  <button type="button" onClick={() => setConfirmDelete(editId)}
                    className="text-red-500 text-sm hover:text-red-600 font-medium">Xóa lịch này</button>
                )}
                <div className={`flex gap-2 ${panel === 'edit' ? 'ml-auto' : 'w-full justify-end'}`}>
                  {panel === 'edit' && editId && (
                    <button type="button" onClick={handlePreview} disabled={previewing}
                      className="px-4 py-2 text-sm text-purple-600 border border-purple-200 hover:bg-purple-50 rounded-lg font-medium disabled:opacity-50 flex items-center gap-1.5">
                      {previewing
                        ? <><svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Đang tải...</>
                        : <><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>Xem trước</>}
                    </button>
                  )}
                  <button type="button" onClick={closePanel} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Hủy</button>
                  <button type="submit" disabled={saving}
                    className="px-5 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                    {saving ? 'Đang lưu...' : panel === 'create' ? 'Tạo lịch' : 'Lưu thay đổi'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete Confirm Modal ── */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full">
            <h4 className="font-semibold text-gray-900 mb-2">Xóa lịch báo cáo?</h4>
            <p className="text-sm text-gray-500 mb-5">Hành động này không thể hoàn tác. Lịch sử gửi cũng sẽ bị xóa.</p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmDelete(null)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Hủy</button>
              <button onClick={() => handleDelete(confirmDelete)} className="px-4 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 font-medium">Xóa</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Email Preview Modal ── */}
      {previewHtml !== null && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex flex-col items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl flex flex-col w-full max-w-4xl" style={{ height: 'calc(100vh - 64px)' }}>
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <svg className="w-4 h-4 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                </svg>
                <span className="font-semibold text-gray-900 text-sm">Xem trước email báo cáo</span>
                <span className="text-[11px] text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">HTML email</span>
              </div>
              <button
                onClick={() => setPreviewHtml(null)}
                className="w-7 h-7 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </div>
            {/* iframe */}
            <iframe
              srcDoc={previewHtml}
              title="Email Preview"
              className="flex-1 w-full rounded-b-2xl"
              sandbox="allow-same-origin"
            />
          </div>
        </div>
      )}
    </div>
  );
}
