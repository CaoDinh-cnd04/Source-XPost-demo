import { useState, useEffect, useMemo, useCallback, useRef, type MouseEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import api from '../../lib/axios';
import {
  getLocalDateBounds,
  getReportingTimezone,
  REPORTING_TZ_UPDATED_EVENT,
  latestAnalyticsDateYmd,
  getUtcOffsetLabel,
} from '../../lib/userTimezone';

interface Site { id: string; siteUrl: string; isActive: boolean; lastSyncedAtUtc: string | null; }
interface DailyRow { date: string; hour?: number | null; clicks: number; impressions: number; ctr: number; position: number; }

type GscOverviewSeriesKey = 'clicks' | 'impressions' | 'ctr' | 'position';

const GSC_KPI_LABEL_TO_SERIES: Record<string, GscOverviewSeriesKey> = {
  'Total Clicks': 'clicks',
  'Total Impressions': 'impressions',
  'Avg CTR': 'ctr',
  'Avg Position': 'position',
};
interface MetricRow { query?: string; page?: string; clicks: number; impressions: number; ctr: number; position: number; }
interface QueryRankChange {
  query: string;
  previousAvgPosition: number;
  currentAvgPosition: number;
  positionWorsenedBy: number;
  currentClicks: number;
  currentImpressions: number;
}
interface CtrOpportunity {
  query?: string | null;
  page?: string | null;
  impressions: number;
  clicks: number;
  ctr: number;
  avgPosition: number;
  siteCtrBenchmark: number;
}
interface SeoInsight {
  code: string;
  title: string;
  detail: string;
  query?: string | null;
  page?: string | null;
  priority: number;
}
interface Summary {
  totalClicks: number;
  totalImpressions: number;
  avgCtr: number;
  avgPosition: number;
  clicksChangePct: number;
  daily: DailyRow[];
  topQueries: MetricRow[];
  topPages: MetricRow[];
  queriesDeclining?: QueryRankChange[];
  lowCtrQueries?: CtrOpportunity[];
  lowCtrPages?: CtrOpportunity[];
  seoInsights?: SeoInsight[];
}

interface UrlInspectionResult {
  inspectionUrl: string;
  coverageState: string;
  indexingState: string;
  robotsTxtState: string;
  pageFetchState: string;
  lastCrawlTime: string | null;
  isIndexed: boolean;
  canonicalUrl: string | null;
  sitemapLastSubmitted: string | null;
  issues: string[];
  statusLabel?: string | null;
  reasonLabel?: string | null;
  previousIsIndexed?: boolean | null;
  previousInspectedAtUtc?: string | null;
  /** Link chuẩn từ Google API (tham số id là token, không phải URL trang). */
  inspectionResultLink?: string | null;
}

interface GscIndexOverview {
  totalTracked: number;
  indexedCount: number;
  notIndexedCount: number;
  indexPercent: number;
  daily: { date: string; indexedCount: number; notIndexedCount: number; totalTracked: number; indexPercent: number }[];
  warnings: string[];
  indexPercentYesterday?: number | null;
  indexPercentChangeVsYesterday?: number | null;
  sitemapsLive?: {
    fetchedAtUtc?: string | null;
    sitemapCount: number;
    estimatedUrlsSubmittedInSitemaps?: number | null;
    error?: string | null;
  } | null;
}

interface GscIndexUrlRow {
  id: string;
  url: string;
  status: string;
  reason: string;
  lastCheckedUtc: string;
  isMonitored: boolean;
  previousIsIndexed?: boolean | null;
  previousCheckedUtc?: string | null;
}

interface GscIndexUrlList {
  total: number;
  page: number;
  pageSize: number;
  items: GscIndexUrlRow[];
}

interface GscIndexNotIndexedReasonRow {
  reason: string;
  source: string;
  validation: string;
  pageCount: number;
  trend: number[];
}

interface GscIndexNotIndexedReasons {
  items: GscIndexNotIndexedReasonRow[];
}

interface GscIndexReasonDetail {
  reason: string;
  summaryLine: string;
  learnMoreUrl?: string | null;
  firstDetectedUtc?: string | null;
  totalUrls: number;
  dailyAffected: { date: string; affectedCount: number }[];
  urls: { id: string; url: string; lastCrawlTime?: string | null; inspectedAtUtc: string }[];
  page: number;
  pageSize: number;
  apiNote: string;
}

interface GscBulkSummary {
  total: number;
  succeeded: number;
  failed: number;
  results: { url: string; ok: boolean; result?: UrlInspectionResult | null; error?: string | null }[];
}

interface SitemapRow {
  path: string;
  type: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isSitemapsIndex: boolean;
  pageCount: number | null;
  warnings: string | null;
  errors: string | null;
}

const fmtNum = (n: number) => n.toLocaleString();
const fmtPct = (n: number) => (n * 100).toFixed(2) + '%';
const fmtPos = (n: number) => n.toFixed(1);

/** Nhãn trục X kiểu GSC (vd. 4/2 cho ngày địa phương). */
function formatIndexChartTick(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d);
  return `${dt.getDate()}/${dt.getMonth() + 1}`;
}

function GscIndexReasonSparkline({ values }: { values: number[] }) {
  const w = 80;
  const h = 24;
  const max = Math.max(1, ...values);
  const n = values.length;
  const pts = values.map((v, i) => {
    const x = n <= 1 ? w / 2 : (i / (n - 1)) * (w - 2) + 1;
    const y = h - 2 - (v / max) * (h - 6);
    return `${x},${y}`;
  }).join(' ');
  return (
    <svg width={w} height={h} className="text-gray-500 shrink-0" aria-hidden>
      <polyline fill="none" stroke="currentColor" strokeWidth="1.25" points={pts} />
    </svg>
  );
}

function compareGscDailyRows(a: DailyRow, b: DailyRow): number {
  const c = a.date.localeCompare(b.date);
  if (c !== 0) return c;
  const ah = a.hour ?? -1;
  const bh = b.hour ?? -1;
  return ah - bh;
}

function gscDailyRowKey(d: DailyRow): string {
  return d.hour != null ? `${d.date}T${String(d.hour).padStart(2, '0')}` : d.date;
}

function gscDailyRowLabel(d: DailyRow): string {
  if (d.hour != null) return `${d.date} ${String(d.hour).padStart(2, '0')}:00 (PT)`;
  return d.date;
}

// getGscSummaryDateBounds → dùng getLocalDateBounds (+ múi giờ báo cáo từ IP / trình duyệt)
function getGscSummaryDateBounds(
  dateRange: string,
  customFrom?: string,
  customTo?: string,
  reportingTimeZone?: string,
): { from: string; to: string } {
  if (dateRange === '24h') return { from: '', to: '' }; // rolling24h dùng API riêng, không cần from/to
  return getLocalDateBounds(dateRange, customFrom, customTo, reportingTimeZone);
}

/** Tham số days cho content-decay (API cần số nguyên). */
function getGscDecayDayParam(dateRange: string): number {
  if (dateRange === '24h') return 1;
  const n = parseInt(dateRange, 10);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

/** GSC often returns *_UNSPECIFIED for fields that do not apply (common when inspecting sitemap XML, not HTML). */
function formatGscInspectDetail(value: string | null | undefined): string {
  if (value == null || String(value).trim() === '') return '—';
  const v = String(value).trim();
  if (v === 'UNSPECIFIED' || v.endsWith('_UNSPECIFIED')) return '—';
  return v;
}

function parseSitemapIssueCount(v: string | null | undefined): number | null {
  if (v == null || String(v).trim() === '') return null;
  const n = Number.parseInt(String(v).trim(), 10);
  return Number.isFinite(n) ? n : null;
}

type GscSearchTypeKey = 'web' | 'image' | 'video' | 'news';

const GSC_SEARCH_TYPE_LABELS: Record<GscSearchTypeKey, string> = {
  web: 'Web',
  image: 'Hình ảnh',
  video: 'Video',
  news: 'Tin tức',
};

const GSC_CHART_LINE_STROKE = 1;

function CompareGscClicksLineChart(props: {
  keys: string[];
  labelAt: (key: string) => string;
  seriesA: {
    label: string;
    color: string;
    getClicks: (key: string) => number;
    getImpressions?: (key: string) => number;
  };
  seriesB: {
    label: string;
    color: string;
    getClicks: (key: string) => number;
    getImpressions?: (key: string) => number;
  };
}) {
  const { keys, labelAt, seriesA, seriesB } = props;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tip, setTip] = useState<{ px: number; py: number; idx: number } | null>(null);

  if (keys.length === 0) return null;
  const padX = 4;
  const padY = 8;
  const w = 400;
  const h = 140;
  const maxY = Math.max(
    1,
    ...keys.map(k => Math.max(seriesA.getClicks(k), seriesB.getClicks(k))),
  );
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  const step = keys.length > 1 ? innerW / (keys.length - 1) : 0;

  const xAt = (i: number) => padX + (keys.length > 1 ? i * step : innerW / 2);
  const yAtClicks = (clicks: number) => padY + innerH - (clicks / maxY) * innerH;

  const pt = (getClicks: (key: string) => number) =>
    keys
      .map((k, i) => `${xAt(i).toFixed(2)},${yAtClicks(getClicks(k)).toFixed(2)}`)
      .join(' ');

  const nearestIdx = (svgX: number) => {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < keys.length; i++) {
      const d = Math.abs(svgX - xAt(i));
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };

  const onSvgPointer = (e: MouseEvent<SVGSVGElement>) => {
    const el = svgRef.current;
    if (!el) return;
    const p = el.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const ctm = el.getScreenCTM();
    if (!ctm) return;
    const cur = p.matrixTransform(ctm.inverse());
    setTip({ px: e.clientX, py: e.clientY, idx: nearestIdx(cur.x) });
  };

  const hi = tip ? tip.idx : null;
  const k = hi != null ? keys[hi] : null;

  return (
    <div className="w-full relative">
      <svg
        ref={svgRef}
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="overflow-visible cursor-crosshair touch-none"
        preserveAspectRatio="none"
        onMouseMove={onSvgPointer}
        onMouseLeave={() => setTip(null)}
      >
        {hi != null && (
          <line
            x1={xAt(hi)}
            x2={xAt(hi)}
            y1={padY}
            y2={padY + innerH}
            stroke="#cbd5e1"
            strokeWidth={GSC_CHART_LINE_STROKE}
            strokeDasharray="3 3"
            pointerEvents="none"
          />
        )}
        <polyline
          fill="none"
          stroke={seriesA.color}
          strokeWidth={GSC_CHART_LINE_STROKE}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={pt(seriesA.getClicks)}
        />
        <polyline
          fill="none"
          stroke={seriesB.color}
          strokeWidth={GSC_CHART_LINE_STROKE}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={pt(seriesB.getClicks)}
        />
        {hi != null && k != null ? (
          <>
            <circle cx={xAt(hi)} cy={yAtClicks(seriesA.getClicks(k))} r={3} fill="white" stroke={seriesA.color} strokeWidth={GSC_CHART_LINE_STROKE} pointerEvents="none" />
            <circle cx={xAt(hi)} cy={yAtClicks(seriesB.getClicks(k))} r={3} fill="white" stroke={seriesB.color} strokeWidth={GSC_CHART_LINE_STROKE} pointerEvents="none" />
          </>
        ) : null}
      </svg>
      {tip && k != null ? (
        <div
          className="fixed z-[200] pointer-events-none rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg max-w-[240px]"
          style={{ left: Math.min(tip.px + 14, typeof window !== 'undefined' ? window.innerWidth - 260 : tip.px + 14), top: tip.py + 12 }}
        >
          <p className="font-medium text-gray-800 border-b border-gray-100 pb-1 mb-1.5">{labelAt(k)}</p>
          <p className="text-gray-700">
            <span className="text-[10px] uppercase text-gray-500">{seriesA.label}</span>
            <br />
            Lượt nhấp: <strong>{seriesA.getClicks(k).toLocaleString()}</strong>
            {seriesA.getImpressions != null ? (
              <>
                <br />
                Lượt hiển thị: <strong>{seriesA.getImpressions(k).toLocaleString()}</strong>
              </>
            ) : null}
          </p>
          <p className="text-gray-700 mt-1.5 pt-1 border-t border-gray-50">
            <span className="text-[10px] uppercase text-gray-500">{seriesB.label}</span>
            <br />
            Lượt nhấp: <strong>{seriesB.getClicks(k).toLocaleString()}</strong>
            {seriesB.getImpressions != null ? (
              <>
                <br />
                Lượt hiển thị: <strong>{seriesB.getImpressions(k).toLocaleString()}</strong>
              </>
            ) : null}
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 rounded-full" style={{ background: seriesA.color }} />
          {seriesA.label}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 rounded-full" style={{ background: seriesB.color }} />
          {seriesB.label}
        </span>
      </div>
      <div className="flex justify-between text-[10px] text-gray-400 mt-1">
        <span className="truncate max-w-[45%]">{labelAt(keys[0])}</span>
        <span className="truncate max-w-[45%] text-right">{labelAt(keys[keys.length - 1])}</span>
      </div>
    </div>
  );
}

/** Biểu đồ đường GSC — tối đa 4 chuỗi; trái/clicks vs ctr có scale riêng nhưng cùng chiều dọc; phải tương tự impressions/position (theo các thẻ KPI). */
function GscDualLineChart(props: {
  sortedDaily: DailyRow[];
  seriesLabel: string;
  seriesVisible: Record<GscOverviewSeriesKey, boolean>;
}) {
  const { sortedDaily, seriesLabel, seriesVisible } = props;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tip, setTip] = useState<{ px: number; py: number; idx: number } | null>(null);

  if (sortedDaily.length === 0) return null;

  const v = seriesVisible;
  const dualL = v.clicks && v.ctr;
  const dualR = v.impressions && v.position;

  const padTop = 18;
  const padBot = 10;
  const innerW = 560;
  const needsLeftPad = v.clicks || v.ctr;
  const needsRightPad = v.impressions || v.position;
  let padL = 12;
  if (needsLeftPad) padL = dualL ? 82 : 58;
  let padR = 12;
  if (needsRightPad) padR = dualR ? 90 : 62;
  const w = padL + innerW + padR;
  const h = 220;
  const innerH = h - padTop - padBot;
  const n = sortedDaily.length;
  const step = n > 1 ? innerW / (n - 1) : 0;

  const maxClicks      = Math.max(1, ...sortedDaily.map(d => d.clicks));
  const maxImpressions = Math.max(1, ...sortedDaily.map(d => d.impressions));
  const maxCtrRaw      = Math.max(1e-9, ...sortedDaily.map(d => Math.max(d.ctr, 0)));
  const maxPosition    = Math.max(1e-9, ...sortedDaily.map(d => Number.isFinite(d.position) ? Math.max(d.position, 1e-6) : 1));

  const xAt = (i: number) => padL + (n > 1 ? i * step : innerW / 2);
  const yOf = (val: number, max: number) => padTop + innerH - (max > 0 ? (val / max) * innerH : 0);

  const ptsC = v.clicks ? sortedDaily.map((d, i) => `${xAt(i).toFixed(2)},${yOf(d.clicks, maxClicks).toFixed(2)}`).join(' ') : '';
  const ptsI = v.impressions ? sortedDaily.map((d, i) => `${xAt(i).toFixed(2)},${yOf(d.impressions, maxImpressions).toFixed(2)}`).join(' ') : '';
  const ptsCtr = v.ctr ? sortedDaily.map((d, i) => `${xAt(i).toFixed(2)},${yOf(d.ctr, maxCtrRaw).toFixed(2)}`).join(' ') : '';
  const ptsP = v.position ? sortedDaily.map((d, i) => `${xAt(i).toFixed(2)},${yOf(d.position || 0, maxPosition).toFixed(2)}`).join(' ') : '';

  const gridPcts = [0, 0.25, 0.5, 0.75, 1];

  const nearestIdx = (svgX: number) => {
    let best = 0; let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(svgX - xAt(i));
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return best;
  };

  const onSvgPointer = (e: MouseEvent<SVGSVGElement>) => {
    const el = svgRef.current; if (!el) return;
    const p = el.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const ctm = el.getScreenCTM(); if (!ctm) return;
    const cur = p.matrixTransform(ctm.inverse());
    setTip({ px: e.clientX, py: e.clientY, idx: nearestIdx(cur.x) });
  };

  const fmtYVolume = (n: number): string =>
    n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M`
      : n >= 1_000 ? `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`
        : String(Math.round(n));

  const fmtPctAxis = (frac: number) => `${(frac * 100).toFixed(1)}%`;

  const hi  = tip?.idx ?? null;
  const row = hi != null ? sortedDaily[hi] : null;

  const lxClicksMain = dualL ? padL - 44 : padL - 8;
  const lxCtrAux = dualL ? padL - 10 : ((v.clicks && !dualL) ? lxClicksMain : padL - 8);
  const rxImpMain = padL + innerW + (dualR ? 6 : 6);
  const rxPosAux = padL + innerW + (dualR ? 24 : 6);

  return (
    <div className="w-full relative">
      <svg
        ref={svgRef}
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        className="overflow-visible cursor-crosshair touch-none"
        preserveAspectRatio="none"
        onMouseMove={onSvgPointer}
        onMouseLeave={() => setTip(null)}
      >
        {gridPcts.map(pct => {
          const y = padTop + innerH - pct * innerH;
          const showCtrTick = dualL || (v.ctr && !v.clicks);
          const showPosTick = dualR || (v.position && !v.impressions);
          return (
            <g key={pct}>
              <line x1={padL} x2={padL + innerW} y1={y} y2={y}
                stroke="#f1f5f9" strokeWidth={1} pointerEvents="none" />
              {v.clicks && (
              <text x={lxClicksMain} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b" fontFamily="system-ui, sans-serif">
                {fmtYVolume(maxClicks * pct)}
              </text>
              )}
              {dualL ? (
              <text x={lxCtrAux} y={y + 4} textAnchor="end" fontSize="9" fill="#92400e" fontFamily="system-ui, sans-serif">
                {fmtPctAxis(maxCtrRaw * pct)}
              </text>
              ) : showCtrTick ? (
              <text x={lxCtrAux} y={y + 4} textAnchor="end" fontSize="10" fill="#92400e" fontFamily="system-ui, sans-serif">
                {fmtPctAxis(maxCtrRaw * pct)}
              </text>
              ) : null}
              {v.impressions && (
              <text x={rxImpMain} y={y + 4} textAnchor="start" fontSize="10" fill="#047857" fontFamily="system-ui, sans-serif">
                {fmtYVolume(maxImpressions * pct)}
              </text>
              )}
              {dualR ? (
              <text x={rxPosAux} y={y + 4} textAnchor="start" fontSize="9" fill="#7c3aed" fontFamily="system-ui, sans-serif">
                {fmtPos(maxPosition * pct)}
              </text>
              ) : showPosTick ? (
              <text x={rxPosAux} y={y + 4} textAnchor="start" fontSize="10" fill="#7c3aed" fontFamily="system-ui, sans-serif">
                {fmtPos(maxPosition * pct)}
              </text>
              ) : null}
            </g>
          );
        })}

        {hi != null && (
          <line x1={xAt(hi)} x2={xAt(hi)} y1={padTop} y2={padTop + innerH}
            stroke="#cbd5e1" strokeWidth={1} strokeDasharray="3 3" pointerEvents="none" />
        )}

        {v.impressions && ptsI.length > 0 && (
          <polyline fill="none" stroke="#16a34a" strokeWidth={2}
            strokeLinejoin="round" strokeLinecap="round" points={ptsI} />
        )}
        {v.position && ptsP.length > 0 && (
          <polyline fill="none" stroke="#9333ea" strokeWidth={1.85}
            strokeLinejoin="round" strokeLinecap="round" points={ptsP}
            opacity={0.95} strokeDasharray="5 4" />
        )}
        {v.clicks && ptsC.length > 0 && (
          <polyline fill="none" stroke="#2563eb" strokeWidth={2}
            strokeLinejoin="round" strokeLinecap="round" points={ptsC} />
        )}
        {v.ctr && ptsCtr.length > 0 && (
          <polyline fill="none" stroke="#d97706" strokeWidth={1.85}
            strokeLinejoin="round" strokeLinecap="round" points={ptsCtr} opacity={0.95} strokeDasharray="4 4" />
        )}

        {hi != null && row && (
          <>
            {v.clicks ? (
              <circle cx={xAt(hi)} cy={yOf(row.clicks, maxClicks)} r={4}
                fill="white" stroke="#2563eb" strokeWidth={2} pointerEvents="none" />
            ) : null}
            {v.impressions ? (
              <circle cx={xAt(hi)} cy={yOf(row.impressions, maxImpressions)} r={4}
                fill="white" stroke="#16a34a" strokeWidth={2} pointerEvents="none" />
            ) : null}
            {v.ctr ? (
              <circle cx={xAt(hi)} cy={yOf(row.ctr, maxCtrRaw)} r={3.75}
                fill="white" stroke="#d97706" strokeWidth={1.75} pointerEvents="none" />
            ) : null}
            {v.position ? (
              <circle cx={xAt(hi)} cy={yOf(row.position || 0, maxPosition)} r={3.75}
                fill="white" stroke="#9333ea" strokeWidth={1.75} pointerEvents="none" />
            ) : null}
          </>
        )}
      </svg>

      {tip && row && (
        <div
          className="fixed z-[200] pointer-events-none rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-xs shadow-lg min-w-[180px]"
          style={{ left: Math.min(tip.px + 14, typeof window !== 'undefined' ? window.innerWidth - 220 : tip.px + 14), top: tip.py + 12 }}
        >
          <p className="font-semibold text-gray-800 border-b border-gray-100 pb-1.5 mb-1.5">{gscDailyRowLabel(row)}</p>
          <div className="space-y-1">
            {v.clicks ? (
              <p className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-gray-500">
                  <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />Clicks
                </span>
                <strong className="text-blue-700">{row.clicks.toLocaleString()}</strong>
              </p>
            ) : null}
            {v.impressions ? (
              <p className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-gray-500">
                  <span className="w-2 h-2 rounded-full bg-green-600 shrink-0" />Impressions
                </span>
                <strong className="text-green-700">{row.impressions.toLocaleString()}</strong>
              </p>
            ) : null}
            {v.ctr ? (
              <p className="flex items-center justify-between gap-3 pt-1 border-t border-gray-50">
                <span className="flex items-center gap-1.5 text-gray-500">
                  <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />CTR
                </span>
                <span className="font-medium">{fmtPct(row.ctr)}</span>
              </p>
            ) : null}
            {v.position ? (
              <p className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-gray-500">
                  <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0" />Vị trí TB
                </span>
                <span className="font-medium">{fmtPos(row.position)}</span>
              </p>
            ) : null}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 mt-4 text-[13px] text-gray-600">
        {v.clicks ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-5 h-[2px] rounded-full bg-blue-600" />
            <span>{seriesLabel} — Clicks <span className="text-gray-400">(trái)</span></span>
          </span>
        ) : null}
        {v.ctr ? (
          <span className="inline-flex items-center gap-1.5">
            <svg width={20} height={6} className="shrink-0 overflow-visible" aria-hidden>
              <line x1={0} y1={3} x2={20} y2={3} stroke="#d97706" strokeWidth={2} strokeDasharray="4 4" />
            </svg>
            <span>CTR — <span className="text-amber-800">%</span></span>
          </span>
        ) : null}
        {v.impressions ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-5 h-[2px] rounded-full bg-green-600" />
            <span>Impressions <span className="text-gray-400">(phải)</span></span>
          </span>
        ) : null}
        {v.position ? (
          <span className="inline-flex items-center gap-1.5">
            <svg width={20} height={6} className="shrink-0 overflow-visible" aria-hidden>
              <line x1={0} y1={3} x2={20} y2={3} stroke="#9333ea" strokeWidth={2} strokeDasharray="5 4" />
            </svg>
            <span>Vị trí TB <span className="text-gray-400">(phải)</span></span>
          </span>
        ) : null}
      </div>

      <div className="flex justify-between text-[11px] text-gray-500 mt-1.5 tracking-tight">
        <span className="truncate max-w-[45%]">{gscDailyRowLabel(sortedDaily[0])}</span>
        <span className="truncate max-w-[45%] text-right">{gscDailyRowLabel(sortedDaily[n - 1])}</span>
      </div>
    </div>
  );
}

function gscCsvCell(v: string | number | null | undefined) {
  const s = v == null ? '' : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function gscDownloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const body = [headers.map(gscCsvCell).join(','), ...rows.map(r => r.map(gscCsvCell).join(','))].join('\r\n');
  const blob = new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function gscSafeSheetName(name: string) {
  return name.replace(/[:\\/?*[\]]/g, '_').slice(0, 31) || 'Sheet';
}

function gscDownloadXlsx(filename: string, sheets: { name: string; rows: (string | number | null | undefined)[][] }[]) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    if (!s.rows.length) continue;
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    XLSX.utils.book_append_sheet(wb, ws, gscSafeSheetName(s.name));
  }
  if (!wb.SheetNames.length) {
    toast.error('Không có dữ liệu để xuất Excel');
    return;
  }
  XLSX.writeFile(wb, filename);
}

/** GSC returns error/warning counts; the old UI joined them in red and looked like "0 of 2 failed". */
function SitemapIssuesDisplay({ sm }: { sm: SitemapRow }) {
  const e = parseSitemapIssueCount(sm.errors);
  const w = parseSitemapIssueCount(sm.warnings);
  if (e === null && w === null) {
    const raw = [sm.errors, sm.warnings].filter(Boolean).join(' · ');
    return <span className="text-gray-500">{raw || '—'}</span>;
  }
  const errN = e ?? 0;
  const warnN = w ?? 0;
  if (errN === 0 && warnN === 0) {
    return <span className="text-gray-500">No issues</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <span className={errN > 0 ? 'font-medium text-red-600' : 'text-gray-500'}>
        {errN} error{errN === 1 ? '' : 's'}
      </span>
      <span className="text-gray-300">·</span>
      <span className={warnN > 0 ? 'text-amber-800' : 'text-gray-500'}>
        {warnN} warning{warnN === 1 ? '' : 's'}
      </span>
    </span>
  );
}

function IndexValidationBadge({ v }: { v: string }) {
  const lower = (v ?? '').toLowerCase();
  if (lower.includes('error') || lower.includes('lỗi'))
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700"><span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />{v}</span>;
  if (lower.includes('warn') || lower.includes('cảnh'))
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800"><span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />{v}</span>;
  if (lower.includes('valid') || lower.includes('hợp lệ') || lower.includes('passed'))
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-green-100 text-green-700"><span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />{v}</span>;
  if (lower.includes('start') || lower.includes('bắt đầu'))
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-700"><span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />{v}</span>;
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600"><span className="w-1.5 h-1.5 rounded-full bg-gray-400 shrink-0" />{v || '—'}</span>;
}

function IndexSourceBadge({ s }: { s: string }) {
  const lower = (s ?? '').toLowerCase();
  if (lower === 'google') return <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-100">Google</span>;
  if (lower === 'user') return <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-violet-50 text-violet-700 border border-violet-100">User</span>;
  return <span className="text-[10px] text-gray-500">{s || '—'}</span>;
}

function IndexStatusBadge({ indexed, label }: { indexed: boolean; label?: string }) {
  return indexed
    ? <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-green-100 text-green-800"><span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />{label ?? 'Đã lập chỉ mục'}</span>
    : <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-700"><span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />{label ?? 'Chưa lập chỉ mục'}</span>;
}

export default function GscReport() {
  const [sites, setSites] = useState<Site[]>([]);
  const [selectedSite, setSelectedSite] = useState('');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [searchParams] = useSearchParams();
  type TabKey = 'overview' | 'queries' | 'pages' | 'insights' | 'brand' | 'decay' | 'cannibalization' | 'indexing' | 'ai';
  const tab = (searchParams.get('tab') as TabKey) ?? 'overview';

  const [aiInsights, setAiInsights] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [dateRange, setDateRange] = useState('30');
  const [customFrom, setCustomFrom] = useState(() =>
    getLocalDateBounds('31', undefined, undefined, getReportingTimezone()).from);
  const [customTo, setCustomTo] = useState(() =>
    getLocalDateBounds('31', undefined, undefined, getReportingTimezone()).to);

  /** Múi giờ theo IP (sau đăng nhập) hoặc trình duyệt — căn chỉnh khoảng ngày GSC như GA4 */
  const [reportingTz, setReportingTz] = useState(() => getReportingTimezone());
  useEffect(() => {
    const onTz = () => setReportingTz(getReportingTimezone());
    window.addEventListener(REPORTING_TZ_UPDATED_EVENT, onTz);
    return () => window.removeEventListener(REPORTING_TZ_UPDATED_EVENT, onTz);
  }, []);
  const [gscSearchMode, setGscSearchMode] = useState<'filter' | 'compare'>('filter');
  const [gscSearchType, setGscSearchType] = useState<GscSearchTypeKey>('web');
  const [gscCompareTypes, setGscCompareTypes] = useState<{ a: GscSearchTypeKey; b: GscSearchTypeKey }>({ a: 'web', b: 'image' });
  const [overviewSeriesVisible, setOverviewSeriesVisible] = useState<Record<GscOverviewSeriesKey, boolean>>({
    clicks: true,
    impressions: true,
    ctr: false,
    position: false,
  });
  useEffect(() => {
    setOverviewSeriesVisible({ clicks: true, impressions: true, ctr: false, position: false });
  }, [selectedSite]);
  const [summaryCompare, setSummaryCompare] = useState<Summary | null>(null);

  const [searchTypeModalOpen, setSearchTypeModalOpen] = useState(false);
  const [searchTypeModalTab, setSearchTypeModalTab] = useState<'filter' | 'compare'>('filter');
  const [draftFilterType, setDraftFilterType] = useState<GscSearchTypeKey>('web');
  const [draftCompareA, setDraftCompareA] = useState<GscSearchTypeKey>('web');
  const [draftCompareB, setDraftCompareB] = useState<GscSearchTypeKey>('image');

  // Brand analysis state
  const [brandKeywords, setBrandKeywords] = useState('');
  const [brandData, setBrandData] = useState<{ brandedClicks: number; brandedImpressions: number; brandedCtr: number; brandedAvgPosition: number; nonBrandedClicks: number; nonBrandedImpressions: number; nonBrandedCtr: number; nonBrandedAvgPosition: number; topBrandedQueries: { query: string; clicks: number; impressions: number; ctr: number; position: number }[]; topNonBrandedQueries: { query: string; clicks: number; impressions: number; ctr: number; position: number }[] } | null>(null);
  const [brandLoading, setBrandLoading] = useState(false);

  // Content decay state
  const [decayData, setDecayData] = useState<{ page: string; currentClicks: number; previousClicks: number; clicksChangePct: number; currentImpressions: number; currentAvgPosition: number }[]>([]);
  const [decayLoading, setDecayLoading] = useState(false);

  // Cannibalization state
  const [cannibData, setCannibData] = useState<{ query: string; totalImpressions: number; totalClicks: number; competingUrls: { page: string; impressions: number; clicks: number; avgPosition: number }[] }[]>([]);
  const [cannibLoading, setCannibLoading] = useState(false);

  const [inspectUrl, setInspectUrl] = useState('');
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectResult, setInspectResult] = useState<UrlInspectionResult | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);

  const [sitemaps, setSitemaps] = useState<SitemapRow[]>([]);
  const [sitemapsLoading, setSitemapsLoading] = useState(false);
  const [newSitemapUrl, setNewSitemapUrl] = useState('');
  const [sitemapSubmitting, setSitemapSubmitting] = useState(false);

  const [indexOverview, setIndexOverview] = useState<GscIndexOverview | null>(null);
  const [indexOverviewLoading, setIndexOverviewLoading] = useState(false);
  const [indexUrls, setIndexUrls] = useState<GscIndexUrlList | null>(null);
  const [indexUrlsLoading, setIndexUrlsLoading] = useState(false);
  const [indexPage, setIndexPage] = useState(1);
  const [urlQuery, setUrlQuery] = useState('');
  const [urlQueryInput, setUrlQueryInput] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<GscBulkSummary | null>(null);

  const [indexNotIndexedReasons, setIndexNotIndexedReasons] = useState<GscIndexNotIndexedReasons | null>(null);
  const [indexReasonsLoading, setIndexReasonsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'indexed' | 'notIndexed'>('all');
  const [indexValidationFilter, setIndexValidationFilter] = useState<'error' | 'warn' | 'excluded' | 'indexed' | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [showIndexImpressions, setShowIndexImpressions] = useState(false);
  const indexingUrlListRef = useRef<HTMLDivElement | null>(null);
  const [indexDrillReason, setIndexDrillReason] = useState<string | null>(null);
  const [indexDrillPage, setIndexDrillPage] = useState(1);
  const [indexDrillData, setIndexDrillData] = useState<GscIndexReasonDetail | null>(null);
  const [indexDrillLoading, setIndexDrillLoading] = useState(false);
  const [indexDrillRefresh, setIndexDrillRefresh] = useState(0);

  useEffect(() => {
    api.get('/marketing/gsc/sites').then(r => {
      setSites(r.data);
      const paramSiteId = searchParams.get('siteId');
      const found = paramSiteId && r.data.find((s: Site) => s.id === paramSiteId);
      if (found) setSelectedSite(paramSiteId!);
      else if (r.data.length > 0) setSelectedSite(r.data[0].id);
    });
    const r = searchParams.get('reason');
    if (tab === 'indexing' && r) {
      setIndexDrillReason(r);
      setIndexDrillPage(Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1));
    }
  }, []);

  const loadSitemaps = async () => {
    if (!selectedSite) return;
    setSitemapsLoading(true);
    try {
      const res = await api.get<SitemapRow[]>(`/marketing/gsc/sitemaps/${selectedSite}`);
      setSitemaps(res.data ?? []);
    } catch {
      toast.error('Could not load sitemaps');
      setSitemaps([]);
    } finally {
      setSitemapsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedSite && tab === 'indexing') loadSitemaps();
  }, [selectedSite, tab]);

  // Auto-run content-decay analysis when navigating to that tab
  useEffect(() => {
    if (tab !== 'decay' || !selectedSite) return;
    setDecayLoading(true);
    api.get(`/marketing/gsc/content-decay/${selectedSite}`, { params: { days: getGscDecayDayParam(dateRange) } })
      .then(r => setDecayData(r.data.decayingPages ?? []))
      .catch(() => toast.error('Content decay analysis failed'))
      .finally(() => setDecayLoading(false));
  }, [tab, selectedSite, dateRange, customFrom, customTo]);

  // Auto-run cannibalization analysis when navigating to that tab
  useEffect(() => {
    if (tab !== 'cannibalization' || !selectedSite) return;
    setCannibLoading(true);
    const { from, to } = getGscSummaryDateBounds(dateRange, customFrom, customTo, reportingTz);
    api.get(`/marketing/gsc/cannibalization/${selectedSite}`, { params: { from, to } })
      .then(r => setCannibData(r.data.groups ?? []))
      .catch(() => toast.error('Cannibalization analysis failed'))
      .finally(() => setCannibLoading(false));
  }, [tab, selectedSite, dateRange, customFrom, customTo, reportingTz]);

  const loadIndexOverview = async () => {
    if (!selectedSite) return;
    setIndexOverviewLoading(true);
    try {
      const res = await api.get<GscIndexOverview>(`/marketing/gsc/index/overview/${selectedSite}`);
      setIndexOverview(res.data);
    } catch {
      toast.error('Could not load index overview');
      setIndexOverview(null);
    } finally {
      setIndexOverviewLoading(false);
    }
  };

  const loadIndexNotIndexedReasons = async () => {
    if (!selectedSite) return;
    setIndexReasonsLoading(true);
    try {
      const res = await api.get<GscIndexNotIndexedReasons>(`/marketing/gsc/index/not-indexed-reasons/${selectedSite}`);
      setIndexNotIndexedReasons(res.data);
    } catch {
      toast.error('Could not load not-indexed reasons');
      setIndexNotIndexedReasons(null);
    } finally {
      setIndexReasonsLoading(false);
    }
  };

  const loadIndexUrls = async (page = indexPage, sf = statusFilter) => {
    if (!selectedSite) return;
    setIndexUrlsLoading(true);
    try {
      const q = urlQuery.trim() ? `&q=${encodeURIComponent(urlQuery.trim())}` : '';
      const s = sf !== 'all' ? `&status=${sf}` : '';
      const res = await api.get<GscIndexUrlList>(`/marketing/gsc/index/urls/${selectedSite}?page=${page}&pageSize=25${q}${s}`);
      setIndexUrls(res.data);
    } catch {
      toast.error('Could not load URL index list');
      setIndexUrls(null);
    } finally {
      setIndexUrlsLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedSite || tab !== 'indexing') return;
    loadIndexOverview();
    void loadIndexNotIndexedReasons();
  }, [selectedSite, tab]);

  useEffect(() => {
    if (!selectedSite || tab !== 'indexing') return;
    void loadIndexUrls(indexPage, statusFilter);
  }, [selectedSite, tab, indexPage, urlQuery, statusFilter]);

  useEffect(() => {
    if (!selectedSite || tab !== 'indexing' || !indexDrillReason) {
      setIndexDrillData(null);
      return;
    }
    let cancelled = false;
    setIndexDrillLoading(true);
    const q = encodeURIComponent(indexDrillReason);
    void api.get<GscIndexReasonDetail>(`/marketing/gsc/index/not-indexed-reason-detail/${selectedSite}?reason=${q}&page=${indexDrillPage}&pageSize=50`)
      .then(res => { if (!cancelled) setIndexDrillData(res.data); })
      .catch(() => {
        if (!cancelled) {
          toast.error('Không tải được chi tiết lý do.');
          setIndexDrillData(null);
        }
      })
      .finally(() => { if (!cancelled) setIndexDrillLoading(false); });
    return () => { cancelled = true; };
  }, [selectedSite, tab, indexDrillReason, indexDrillPage, indexDrillRefresh]);

  const currentGscSiteUrl = useMemo(() => sites.find(s => s.id === selectedSite)?.siteUrl ?? '', [sites, selectedSite]);

  const toggleMonitored = async (row: GscIndexUrlRow) => {
    try {
      await api.patch(`/marketing/gsc/index/urls/${row.id}/monitored`, { isMonitored: !row.isMonitored });
      toast.success(row.isMonitored ? 'Stopped monitoring' : 'Now monitoring — email if deindexed');
      loadIndexUrls();
      loadIndexOverview();
    } catch {
      toast.error('Could not update monitor flag');
    }
  };

  const runBulkInspect = async (urls: string[]) => {
    if (!selectedSite || urls.length === 0) return;
    setBulkRunning(true);
    setBulkSummary(null);
    try {
      const res = await api.post<GscBulkSummary>('/marketing/gsc/inspect-url/bulk', {
        siteId: selectedSite,
        urls,
        delayMsBetweenCalls: 600,
      });
      setBulkSummary(res.data);
      toast.success(`Bulk inspect: ${res.data.succeeded} ok, ${res.data.failed} failed`);
      loadIndexOverview();
      void loadIndexNotIndexedReasons();
      loadIndexUrls(1);
      setIndexPage(1);
      setIndexDrillRefresh(x => x + 1);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
        : undefined;
      toast.error(msg || 'Bulk inspect failed');
    } finally {
      setBulkRunning(false);
    }
  };

  const runBulkFromText = (e: React.FormEvent) => {
    e.preventDefault();
    const urls = bulkText.split(/[\r\n,]+/).map(s => s.trim()).filter(Boolean);
    void runBulkInspect(urls);
  };

  const onBulkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedSite) return;
    setBulkRunning(true);
    setBulkSummary(null);
    try {
      const fd = new FormData();
      fd.append('siteId', selectedSite);
      fd.append('file', file);
      const res = await api.post<GscBulkSummary>('/marketing/gsc/inspect-url/bulk-upload', fd);
      setBulkSummary(res.data);
      toast.success(`File bulk: ${res.data.succeeded} ok, ${res.data.failed} failed`);
      loadIndexOverview();
      void loadIndexNotIndexedReasons();
      loadIndexUrls(1);
      setIndexPage(1);
      setIndexDrillRefresh(x => x + 1);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
        : undefined;
      toast.error(msg || 'Bulk upload failed');
    } finally {
      setBulkRunning(false);
    }
  };

  const runInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSite || !inspectUrl.trim()) return;
    setInspectLoading(true);
    setInspectResult(null);
    try {
      const res = await api.post<UrlInspectionResult>('/marketing/gsc/inspect-url', {
        siteId: selectedSite,
        inspectionUrl: inspectUrl.trim(),
      });
      setInspectResult(res.data);
      toast.success('URL inspection loaded');
      void loadIndexOverview();
      void loadIndexNotIndexedReasons();
      void loadIndexUrls(indexPage);
      setIndexDrillRefresh(x => x + 1);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
        : undefined;
      toast.error(msg || 'URL inspection failed (check scope / reconnect Google)');
    } finally {
      setInspectLoading(false);
    }
  };

  const runInspectQuick = async (url: string) => {
    if (!selectedSite || !url.trim()) return;
    setInspectLoading(true);
    try {
      const res = await api.post<UrlInspectionResult>('/marketing/gsc/inspect-url', {
        siteId: selectedSite,
        inspectionUrl: url.trim(),
      });
      setInspectResult(res.data);
      setInspectUrl(url.trim());
      toast.success('Đã gọi URL Inspection API (Google)');
      void loadIndexOverview();
      void loadIndexNotIndexedReasons();
      void loadIndexUrls(indexPage);
      setIndexDrillRefresh(x => x + 1);
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
        : undefined;
      toast.error(msg || 'URL Inspection thất bại');
    } finally {
      setInspectLoading(false);
    }
  };

  const submitSitemap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSite || !newSitemapUrl.trim()) return;
    setSitemapSubmitting(true);
    try {
      await api.put(`/marketing/gsc/sitemaps/${selectedSite}`, { sitemapUrl: newSitemapUrl.trim() });
      toast.success('Sitemap submitted');
      setNewSitemapUrl('');
      loadSitemaps();
    } catch (err: unknown) {
      const msg = err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
        : undefined;
      toast.error(msg || 'Submit sitemap failed');
    } finally {
      setSitemapSubmitting(false);
    }
  };

  const removeSitemap = async (path: string) => {
    if (!selectedSite || !confirm('Remove this sitemap from Search Console?')) return;
    try {
      await api.delete(`/marketing/gsc/sitemaps/${selectedSite}`, {
        params: { sitemapUrl: path },
      });
      toast.success('Sitemap removed');
      loadSitemaps();
    } catch {
      toast.error('Remove sitemap failed');
    }
  };

  const loadSummary = useCallback(async () => {
    if (!selectedSite) return;
    const urlFor = (type: GscSearchTypeKey) => {
      const st = `&searchType=${encodeURIComponent(type)}`;
      if (dateRange === '24h') {
        return `/marketing/gsc/summary/${selectedSite}?rolling24h=true${st}`;
      }
      const { from, to } = getGscSummaryDateBounds(dateRange, customFrom, customTo, reportingTz);
      return `/marketing/gsc/summary/${selectedSite}?from=${from}&to=${to}${st}`;
    };
    setLoading(true);
    try {
      if (gscSearchMode === 'compare') {
        const [ra, rb] = await Promise.all([
          api.get<Summary>(urlFor(gscCompareTypes.a)),
          api.get<Summary>(urlFor(gscCompareTypes.b)),
        ]);
        setSummary(ra.data);
        setSummaryCompare(rb.data);
      } else {
        const res = await api.get<Summary>(urlFor(gscSearchType));
        setSummary(res.data);
        setSummaryCompare(null);
      }
    } catch {
      toast.error('Failed to load GSC data');
    } finally {
      setLoading(false);
    }
  }, [selectedSite, dateRange, customFrom, customTo, reportingTz, gscSearchMode, gscSearchType, gscCompareTypes.a, gscCompareTypes.b]);

  const openSearchTypeModal = () => {
    setDraftFilterType(gscSearchType);
    setDraftCompareA(gscCompareTypes.a);
    setDraftCompareB(gscCompareTypes.b);
    setSearchTypeModalTab(gscSearchMode === 'compare' ? 'compare' : 'filter');
    setSearchTypeModalOpen(true);
  };

  const applySearchTypeModal = () => {
    if (searchTypeModalTab === 'filter') {
      setGscSearchMode('filter');
      setGscSearchType(draftFilterType);
      setSummaryCompare(null);
    } else {
      if (draftCompareA === draftCompareB) {
        toast.error('Chọn hai loại tìm kiếm khác nhau để so sánh');
        return;
      }
      setGscSearchMode('compare');
      setGscCompareTypes({ a: draftCompareA, b: draftCompareB });
    }
    setSearchTypeModalOpen(false);
  };

  useEffect(() => {
    if (!selectedSite) return;
    void loadSummary();
  }, [selectedSite, loadSummary]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await api.post(`/marketing/gsc/sync-metrics/${selectedSite}`);
      toast.success('GSC data synced (90 days)');
      loadSummary();
    } catch {
      toast.error('Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const exportBaseName = useMemo(() => {
    const slug = sites.find(s => s.id === selectedSite)?.siteUrl?.replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(0, 48) || 'site';
    const suffix = dateRange === '24h' ? '24h' : dateRange === 'custom' ? `${customFrom}_${customTo}` : `${dateRange}d`;
    if (gscSearchMode === 'compare') {
      return `gsc_${slug}_${suffix}_compare_${gscCompareTypes.a}_vs_${gscCompareTypes.b}`;
    }
    const typeSeg = gscSearchType === 'web' ? '' : `_${gscSearchType}`;
    return `gsc_${slug}_${suffix}${typeSeg}`;
  }, [sites, selectedSite, dateRange, gscSearchMode, gscSearchType, gscCompareTypes.a, gscCompareTypes.b]);

  const compareLineChartModel = useMemo(() => {
    if (gscSearchMode !== 'compare' || !summary || !summaryCompare) return null;
    const rowsA = [...summary.daily].sort(compareGscDailyRows);
    const rowsB = [...summaryCompare.daily].sort(compareGscDailyRows);
    const keySet = new Set<string>();
    rowsA.forEach(d => keySet.add(gscDailyRowKey(d)));
    rowsB.forEach(d => keySet.add(gscDailyRowKey(d)));
    const keys = [...keySet].sort();
    const mapA = new Map(rowsA.map(d => [gscDailyRowKey(d), d]));
    const mapB = new Map(rowsB.map(d => [gscDailyRowKey(d), d]));
    const labelAt = (k: string) => {
      const d = mapA.get(k) ?? mapB.get(k);
      return d ? gscDailyRowLabel(d) : k;
    };
    return { keys, mapA, mapB, labelAt };
  }, [gscSearchMode, summary, summaryCompare]);

  const canExportCurrent = useMemo(() => {
    if (!selectedSite) return false;
    switch (tab) {
      case 'overview':
        if (gscSearchMode === 'compare') {
          return (summary?.daily.length ?? 0) > 0 || (summaryCompare?.daily.length ?? 0) > 0;
        }
        return (summary?.daily.length ?? 0) > 0;
      case 'queries':
        return (summary?.topQueries.length ?? 0) > 0;
      case 'pages':
        return (summary?.topPages.length ?? 0) > 0;
      case 'insights':
        return !!summary && (
          (summary.seoInsights?.length ?? 0) > 0 ||
          (summary.queriesDeclining?.length ?? 0) > 0 ||
          (summary.lowCtrQueries?.length ?? 0) > 0 ||
          (summary.lowCtrPages?.length ?? 0) > 0
        );
      case 'indexing':
        return !!indexOverview || !!inspectResult || (indexUrls?.items.length ?? 0) > 0 || sitemaps.length > 0 || (bulkSummary?.results.length ?? 0) > 0 || (indexNotIndexedReasons?.items.length ?? 0) > 0;
      default:
        return false;
    }
  }, [selectedSite, tab, summary, summaryCompare, gscSearchMode, indexOverview, indexUrls, sitemaps, bulkSummary, inspectResult, indexNotIndexedReasons]);

  const exportCurrentCsv = useCallback(() => {
    if (!selectedSite || !canExportCurrent) {
      toast.error('Chưa có dữ liệu để xuất');
      return;
    }
    let n = 0;
    if (tab === 'overview' && summary) {
      if (gscSearchMode === 'compare' && summaryCompare && compareLineChartModel) {
        const { keys, mapA, mapB, labelAt } = compareLineChartModel;
        const la = GSC_SEARCH_TYPE_LABELS[gscCompareTypes.a];
        const lb = GSC_SEARCH_TYPE_LABELS[gscCompareTypes.b];
        const headers = ['Period', `Clicks_${la}`, `Impr_${la}`, `Clicks_${lb}`, `Impr_${lb}`];
        const rows = keys.map(k => [
          labelAt(k),
          mapA.get(k)?.clicks ?? 0,
          mapA.get(k)?.impressions ?? 0,
          mapB.get(k)?.clicks ?? 0,
          mapB.get(k)?.impressions ?? 0,
        ]);
        gscDownloadCsv(`${exportBaseName}_daily_compare.csv`, headers, rows);
        n = 1;
      } else {
        const sortedDaily = [...summary.daily].sort(compareGscDailyRows);
        const hasHour = sortedDaily.some(d => d.hour != null);
        const headers = hasHour
          ? ['Date', 'Hour_PT', 'Clicks', 'Impressions', 'CTR', 'Position']
          : ['Date', 'Clicks', 'Impressions', 'CTR', 'Position'];
        const rows = hasHour
          ? sortedDaily.map(d => [d.date, d.hour ?? '', d.clicks, d.impressions, d.ctr, d.position])
          : sortedDaily.map(d => [d.date, d.clicks, d.impressions, d.ctr, d.position]);
        gscDownloadCsv(`${exportBaseName}_daily.csv`, headers, rows);
        n = 1;
      }
    } else if (tab === 'queries' && summary) {
      gscDownloadCsv(`${exportBaseName}_queries.csv`, ['Query', 'Clicks', 'Impressions', 'CTR', 'Position'],
        summary.topQueries.map(q => [q.query ?? '', q.clicks, q.impressions, q.ctr, q.position]));
      n = 1;
    } else if (tab === 'pages' && summary) {
      gscDownloadCsv(`${exportBaseName}_pages.csv`, ['Page', 'Clicks', 'Impressions', 'CTR', 'Position'],
        summary.topPages.map(p => [p.page ?? '', p.clicks, p.impressions, p.ctr, p.position]));
      n = 1;
    } else if (tab === 'insights' && summary) {
      if ((summary.seoInsights?.length ?? 0) > 0) {
        gscDownloadCsv(`${exportBaseName}_insights_actions.csv`, ['Code', 'Title', 'Detail', 'Query', 'Page', 'Priority'],
          summary.seoInsights!.map(i => [i.code, i.title, i.detail, i.query ?? '', i.page ?? '', i.priority]));
        n++;
      }
      if ((summary.queriesDeclining?.length ?? 0) > 0) {
        gscDownloadCsv(`${exportBaseName}_insights_declining_queries.csv`, ['Query', 'PrevAvgPosition', 'CurrentAvgPosition', 'WorseBy', 'Clicks', 'Impressions'],
          summary.queriesDeclining!.map(q => [q.query, q.previousAvgPosition, q.currentAvgPosition, q.positionWorsenedBy, q.currentClicks, q.currentImpressions]));
        n++;
      }
      if ((summary.lowCtrQueries?.length ?? 0) > 0) {
        gscDownloadCsv(`${exportBaseName}_insights_low_ctr_queries.csv`, ['Query', 'Impressions', 'Clicks', 'CTR', 'AvgPosition', 'SiteCtrBenchmark'],
          summary.lowCtrQueries!.map(q => [q.query ?? '', q.impressions, q.clicks, q.ctr, q.avgPosition, q.siteCtrBenchmark]));
        n++;
      }
      if ((summary.lowCtrPages?.length ?? 0) > 0) {
        gscDownloadCsv(`${exportBaseName}_insights_low_ctr_pages.csv`, ['Page', 'Impressions', 'Clicks', 'CTR', 'AvgPosition', 'SiteCtrBenchmark'],
          summary.lowCtrPages!.map(p => [p.page ?? '', p.impressions, p.clicks, p.ctr, p.avgPosition, p.siteCtrBenchmark]));
        n++;
      }
    } else if (tab === 'indexing') {
      if (indexOverview) {
        const kpiRows: (string | number)[][] = [
          ['totalTracked', indexOverview.totalTracked],
          ['indexedCount', indexOverview.indexedCount],
          ['notIndexedCount', indexOverview.notIndexedCount],
          ['indexPercent', indexOverview.indexPercent],
          ['indexPercentYesterday', indexOverview.indexPercentYesterday ?? ''],
          ['indexPercentChangeVsYesterday', indexOverview.indexPercentChangeVsYesterday ?? ''],
        ];
        gscDownloadCsv(`${exportBaseName}_index_overview_kpis.csv`, ['Metric', 'Value'], kpiRows);
        n++;
        if (indexOverview.daily.length > 0) {
          gscDownloadCsv(`${exportBaseName}_index_daily.csv`, ['Date', 'indexedCount', 'notIndexedCount', 'totalTracked', 'indexPercent'],
            indexOverview.daily.map(d => [d.date, d.indexedCount, d.notIndexedCount, d.totalTracked, d.indexPercent]));
          n++;
        }
        if ((indexOverview.warnings?.length ?? 0) > 0) {
          gscDownloadCsv(`${exportBaseName}_index_warnings.csv`, ['Warning'], indexOverview.warnings!.map(w => [w]));
          n++;
        }
      }
      if (indexNotIndexedReasons && indexNotIndexedReasons.items.length > 0) {
        gscDownloadCsv(`${exportBaseName}_index_not_indexed_reasons.csv`, ['Reason', 'Source', 'Validation', 'PageCount', 'Trend14d'],
          indexNotIndexedReasons.items.map(r => [r.reason, r.source, r.validation, r.pageCount, r.trend.join('|')]));
        n++;
      }
      if (indexUrls && indexUrls.items.length > 0) {
        gscDownloadCsv(`${exportBaseName}_urls_page${indexUrls.page}.csv`, ['URL', 'Status', 'Reason', 'LastCheckedUtc', 'PreviousIsIndexed', 'PreviousCheckedUtc', 'IsMonitored'],
          indexUrls.items.map(r => [
            r.url, r.status, r.reason, r.lastCheckedUtc,
            r.previousIsIndexed == null ? '' : r.previousIsIndexed ? 'true' : 'false',
            r.previousCheckedUtc ?? '', r.isMonitored ? 'true' : 'false',
          ]));
        n++;
      }
      if (sitemaps.length > 0) {
        gscDownloadCsv(`${exportBaseName}_sitemaps.csv`, ['Path', 'Type', 'IsSitemapsIndex', 'PageCount', 'LastSubmitted', 'LastDownloaded', 'Warnings', 'Errors'],
          sitemaps.map(sm => [sm.path, sm.type, sm.isSitemapsIndex ? 'true' : 'false', sm.pageCount ?? '', sm.lastSubmitted ?? '', sm.lastDownloaded ?? '', sm.warnings ?? '', sm.errors ?? '']));
        n++;
      }
      if (bulkSummary && bulkSummary.results.length > 0) {
        gscDownloadCsv(`${exportBaseName}_bulk_inspection.csv`, ['URL', 'Ok', 'Error', 'CoverageState', 'IndexingState'],
          bulkSummary.results.map(r => [
            r.url, r.ok ? 'true' : 'false', r.error ?? '',
            r.result?.coverageState ?? '', r.result?.indexingState ?? '',
          ]));
        n++;
      }
      if (inspectResult) {
        gscDownloadCsv(`${exportBaseName}_url_inspection.csv`, ['Field', 'Value'], [
          ['inspectionUrl', inspectResult.inspectionUrl],
          ['statusLabel', inspectResult.statusLabel ?? ''],
          ['isIndexed', inspectResult.isIndexed ? 'true' : 'false'],
          ['reasonLabel', inspectResult.reasonLabel ?? ''],
          ['coverageState', inspectResult.coverageState],
          ['indexingState', inspectResult.indexingState],
          ['pageFetchState', inspectResult.pageFetchState],
          ['robotsTxtState', inspectResult.robotsTxtState],
          ['lastCrawlTime', inspectResult.lastCrawlTime ?? ''],
          ['canonicalUrl', inspectResult.canonicalUrl ?? ''],
          ['issues', (inspectResult.issues ?? []).join('; ')],
        ]);
        n++;
      }
    }
    if (n === 0) toast.error('Chưa có dữ liệu để xuất');
    else toast.success(n === 1 ? 'Đã tải CSV' : `Đã tải ${n} file CSV`);
  }, [selectedSite, canExportCurrent, tab, summary, summaryCompare, gscSearchMode, compareLineChartModel, gscCompareTypes, exportBaseName, indexOverview, indexUrls, sitemaps, bulkSummary, inspectResult, indexNotIndexedReasons]);

  const exportCurrentXlsx = useCallback(() => {
    if (!selectedSite || !canExportCurrent) {
      toast.error('Chưa có dữ liệu để xuất');
      return;
    }
    if (tab === 'overview' && summary) {
      if (gscSearchMode === 'compare' && summaryCompare && compareLineChartModel) {
        const { keys, mapA, mapB, labelAt } = compareLineChartModel;
        const la = GSC_SEARCH_TYPE_LABELS[gscCompareTypes.a];
        const lb = GSC_SEARCH_TYPE_LABELS[gscCompareTypes.b];
        const head = ['Period', `Clicks_${la}`, `Impr_${la}`, `Clicks_${lb}`, `Impr_${lb}`];
        const body = keys.map(k => [
          labelAt(k),
          mapA.get(k)?.clicks ?? 0,
          mapA.get(k)?.impressions ?? 0,
          mapB.get(k)?.clicks ?? 0,
          mapB.get(k)?.impressions ?? 0,
        ]);
        gscDownloadXlsx(`${exportBaseName}_daily_compare.xlsx`, [{ name: 'Daily_compare', rows: [head, ...body] }]);
      } else {
        const sortedDaily = [...summary.daily].sort(compareGscDailyRows);
        const hasHour = sortedDaily.some(d => d.hour != null);
        const head = hasHour
          ? ['Date', 'Hour_PT', 'Clicks', 'Impressions', 'CTR', 'Position']
          : ['Date', 'Clicks', 'Impressions', 'CTR', 'Position'];
        const body = hasHour
          ? sortedDaily.map(d => [d.date, d.hour ?? '', d.clicks, d.impressions, d.ctr, d.position])
          : sortedDaily.map(d => [d.date, d.clicks, d.impressions, d.ctr, d.position]);
        gscDownloadXlsx(`${exportBaseName}_daily.xlsx`, [{ name: 'Daily', rows: [head, ...body] }]);
      }
      toast.success('Đã tải Excel');
      return;
    }
    if (tab === 'queries' && summary) {
      gscDownloadXlsx(`${exportBaseName}_queries.xlsx`, [{
        name: 'Queries',
        rows: [['Query', 'Clicks', 'Impressions', 'CTR', 'Position'], ...summary.topQueries.map(q => [q.query ?? '', q.clicks, q.impressions, q.ctr, q.position])],
      }]);
      toast.success('Đã tải Excel');
      return;
    }
    if (tab === 'pages' && summary) {
      gscDownloadXlsx(`${exportBaseName}_pages.xlsx`, [{
        name: 'Pages',
        rows: [['Page', 'Clicks', 'Impressions', 'CTR', 'Position'], ...summary.topPages.map(p => [p.page ?? '', p.clicks, p.impressions, p.ctr, p.position])],
      }]);
      toast.success('Đã tải Excel');
      return;
    }
    if (tab === 'insights' && summary) {
      const sheets: { name: string; rows: (string | number)[][] }[] = [];
      if ((summary.seoInsights?.length ?? 0) > 0) {
        sheets.push({ name: 'SEO_actions', rows: [['Code', 'Title', 'Detail', 'Query', 'Page', 'Priority'], ...summary.seoInsights!.map(i => [i.code, i.title, i.detail, i.query ?? '', i.page ?? '', i.priority])] });
      }
      if ((summary.queriesDeclining?.length ?? 0) > 0) {
        sheets.push({ name: 'Declining_queries', rows: [['Query', 'PrevPos', 'CurrentPos', 'WorseBy', 'Clicks', 'Impr'], ...summary.queriesDeclining!.map(q => [q.query, q.previousAvgPosition, q.currentAvgPosition, q.positionWorsenedBy, q.currentClicks, q.currentImpressions])] });
      }
      if ((summary.lowCtrQueries?.length ?? 0) > 0) {
        sheets.push({ name: 'LowCTR_queries', rows: [['Query', 'Impressions', 'Clicks', 'CTR', 'Pos', 'SiteCTR'], ...summary.lowCtrQueries!.map(q => [q.query ?? '', q.impressions, q.clicks, q.ctr, q.avgPosition, q.siteCtrBenchmark])] });
      }
      if ((summary.lowCtrPages?.length ?? 0) > 0) {
        sheets.push({ name: 'LowCTR_pages', rows: [['Page', 'Impressions', 'Clicks', 'CTR', 'Pos', 'SiteCTR'], ...summary.lowCtrPages!.map(p => [p.page ?? '', p.impressions, p.clicks, p.ctr, p.avgPosition, p.siteCtrBenchmark])] });
      }
      if (!sheets.length) {
        toast.error('Chưa có dữ liệu insights');
        return;
      }
      gscDownloadXlsx(`${exportBaseName}_insights.xlsx`, sheets);
      toast.success('Đã tải Excel');
      return;
    }
    if (tab === 'indexing') {
      const sheets: { name: string; rows: (string | number | null | undefined)[][] }[] = [];
      if (indexOverview) {
        sheets.push({
          name: 'Overview_KPIs',
          rows: [
            ['Metric', 'Value'],
            ['totalTracked', indexOverview.totalTracked],
            ['indexedCount', indexOverview.indexedCount],
            ['notIndexedCount', indexOverview.notIndexedCount],
            ['indexPercent', indexOverview.indexPercent],
            ['indexPercentYesterday', indexOverview.indexPercentYesterday ?? ''],
            ['indexPercentChangeVsYesterday', indexOverview.indexPercentChangeVsYesterday ?? ''],
          ],
        });
        if (indexOverview.daily.length > 0) {
          sheets.push({
            name: 'Index_pct_daily',
            rows: [['Date', 'indexedCount', 'notIndexedCount', 'totalTracked', 'indexPercent'], ...indexOverview.daily.map(d => [d.date, d.indexedCount, d.notIndexedCount, d.totalTracked, d.indexPercent])],
          });
        }
        if ((indexOverview.warnings?.length ?? 0) > 0) {
          sheets.push({ name: 'Warnings', rows: [['Warning'], ...indexOverview.warnings!.map(w => [w])] });
        }
      }
      if (indexNotIndexedReasons && indexNotIndexedReasons.items.length > 0) {
        sheets.push({
          name: 'Not_indexed_reasons',
          rows: [['Reason', 'Source', 'Validation', 'PageCount', 'Trend14d'], ...indexNotIndexedReasons.items.map(r => [r.reason, r.source, r.validation, r.pageCount, r.trend.join('|')])],
        });
      }
      if (inspectResult) {
        sheets.push({
          name: 'Last_inspect',
          rows: [
            ['Field', 'Value'],
            ['inspectionUrl', inspectResult.inspectionUrl],
            ['statusLabel', inspectResult.statusLabel ?? ''],
            ['isIndexed', inspectResult.isIndexed ? 'true' : 'false'],
            ['reasonLabel', inspectResult.reasonLabel ?? ''],
            ['coverageState', inspectResult.coverageState],
            ['indexingState', inspectResult.indexingState],
            ['pageFetchState', inspectResult.pageFetchState],
            ['robotsTxtState', inspectResult.robotsTxtState],
            ['lastCrawlTime', inspectResult.lastCrawlTime ?? ''],
            ['canonicalUrl', inspectResult.canonicalUrl ?? ''],
            ['issues', (inspectResult.issues ?? []).join('; ')],
          ],
        });
      }
      if (indexUrls && indexUrls.items.length > 0) {
        sheets.push({
          name: `URLs_p${indexUrls.page}`,
          rows: [['URL', 'Status', 'Reason', 'LastCheckedUtc', 'PreviousIsIndexed', 'PreviousCheckedUtc', 'IsMonitored'], ...indexUrls.items.map(r => [
            r.url, r.status, r.reason, r.lastCheckedUtc,
            r.previousIsIndexed == null ? '' : (r.previousIsIndexed ? 'true' : 'false'),
            r.previousCheckedUtc ?? '', r.isMonitored ? 'true' : 'false',
          ])],
        });
      }
      if (sitemaps.length > 0) {
        sheets.push({
          name: 'Sitemaps',
          rows: [['Path', 'Type', 'IsIndex', 'PageCount', 'LastSubmitted', 'LastDownloaded', 'Warnings', 'Errors'], ...sitemaps.map(sm => [sm.path, sm.type, sm.isSitemapsIndex ? 'true' : 'false', sm.pageCount ?? '', sm.lastSubmitted ?? '', sm.lastDownloaded ?? '', sm.warnings ?? '', sm.errors ?? ''])],
        });
      }
      if (bulkSummary && bulkSummary.results.length > 0) {
        sheets.push({
          name: 'Bulk_inspect',
          rows: [['URL', 'Ok', 'Error', 'Coverage', 'Indexing'], ...bulkSummary.results.map(r => [r.url, r.ok ? 'true' : 'false', r.error ?? '', r.result?.coverageState ?? '', r.result?.indexingState ?? ''])],
        });
      }
      if (!sheets.length) {
        toast.error('Chưa có dữ liệu indexing');
        return;
      }
      gscDownloadXlsx(`${exportBaseName}_indexing.xlsx`, sheets);
      toast.success('Đã tải Excel');
      return;
    }
    toast.error('Không xuất được tab này');
  }, [selectedSite, canExportCurrent, tab, summary, summaryCompare, gscSearchMode, compareLineChartModel, gscCompareTypes, exportBaseName, indexOverview, indexUrls, sitemaps, bulkSummary, inspectResult, indexNotIndexedReasons]);

  const sortedOverviewDaily = useMemo(
    () => (summary ? [...summary.daily].sort(compareGscDailyRows) : []),
    [summary],
  );
  const overviewDailyHasHour = sortedOverviewDaily.some(d => d.hour != null);

  const indexStackChartData = useMemo(() => {
    if (!indexOverview?.daily?.length) return [];
    const imprByDate = new Map<string, number>();
    if (summary?.daily) {
      for (const d of summary.daily) {
        imprByDate.set(d.date, (imprByDate.get(d.date) ?? 0) + d.impressions);
      }
    }
    return indexOverview.daily.map(d => ({
      date: d.date,
      label: formatIndexChartTick(d.date),
      indexed: d.indexedCount,
      notIndexed: d.notIndexedCount,
      impressions: imprByDate.get(d.date) ?? 0,
    }));
  }, [indexOverview, summary]);

  const indexCategoryBreakdown = useMemo(() => {
    const reasons = indexNotIndexedReasons?.items ?? [];
    const errCount  = reasons.filter(r => (r.validation ?? '').toLowerCase().includes('error')).reduce((s, r) => s + r.pageCount, 0);
    const warnCount = reasons.filter(r => { const v = (r.validation ?? '').toLowerCase(); return v.includes('warn') || v.includes('cảnh'); }).reduce((s, r) => s + r.pageCount, 0);
    const excludedCount = Math.max(0, (indexOverview?.notIndexedCount ?? 0) - errCount - warnCount);
    return { errCount, warnCount, excludedCount, indexedCount: indexOverview?.indexedCount ?? 0 };
  }, [indexNotIndexedReasons, indexOverview]);

  const filteredReasons = useMemo(() => {
    const items = indexNotIndexedReasons?.items ?? [];
    if (!indexValidationFilter || indexValidationFilter === 'indexed') return items;
    if (indexValidationFilter === 'error')    return items.filter(r => (r.validation ?? '').toLowerCase().includes('error'));
    if (indexValidationFilter === 'warn')     return items.filter(r => { const v = (r.validation ?? '').toLowerCase(); return v.includes('warn') || v.includes('cảnh'); });
    if (indexValidationFilter === 'excluded') return items.filter(r => { const v = (r.validation ?? '').toLowerCase(); return !v.includes('error') && !v.includes('warn') && !v.includes('cảnh'); });
    return items;
  }, [indexNotIndexedReasons, indexValidationFilter]);

  return (
    <div className="space-y-6">
      {/* Controls — site selector + overview filters + inspect toggle */}
      <div className="flex flex-wrap gap-3 items-center">
        <select value={selectedSite} onChange={e => setSelectedSite(e.target.value)}
          className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white">
          {sites.map(s => <option key={s.id} value={s.id}>{s.siteUrl}</option>)}
          {sites.length === 0 && <option value="">No sites — connect Google first</option>}
        </select>
        {/* Khoảng ngày / loại tìm kiếm / sync: giữ trên mọi tab GSC (brand, decay, indexing, …) */}
        <>
          <select value={dateRange} onChange={e => setDateRange(e.target.value)}
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white">
            <option value="24h">24h (rolling, API)</option>
            <option value="7">7 ngày qua</option>
            <option value="30">30 ngày qua</option>
            <option value="90">90 ngày qua</option>
            <option value="custom">Tùy chọn ngày...</option>
          </select>
          {dateRange === 'custom' && (
            <div className="flex items-center gap-2">
              <input type="date" value={customFrom} max={latestAnalyticsDateYmd(reportingTz)}
                onChange={e => setCustomFrom(e.target.value)}
                className="px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white" />
              <span className="text-gray-400 text-sm">→</span>
              <input type="date" value={customTo} min={customFrom} max={latestAnalyticsDateYmd(reportingTz)}
                onChange={e => setCustomTo(e.target.value)}
                className="px-2 py-2 border border-gray-200 rounded-lg text-sm bg-white" />
            </div>
          )}
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md bg-gray-50 border border-gray-100 text-[11px] text-gray-500" title={`Múi giờ báo cáo theo IP (đăng nhập) hoặc trình duyệt (UTC${getUtcOffsetLabel(reportingTz)})`}>
            🕐 {reportingTz.split('/').pop()?.replace(/_/g, ' ')} <span className="text-gray-400">UTC{getUtcOffsetLabel(reportingTz)}</span>
          </span>
          <button type="button" onClick={openSearchTypeModal}
            title={gscSearchMode === 'compare'
              ? `${GSC_SEARCH_TYPE_LABELS[gscCompareTypes.a]} so với ${GSC_SEARCH_TYPE_LABELS[gscCompareTypes.b]}`
              : GSC_SEARCH_TYPE_LABELS[gscSearchType]}
            className="inline-flex flex-row items-center gap-2 px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white hover:bg-gray-50 whitespace-nowrap shrink-0 max-w-[min(100%,320px)]">
            <span className="text-[10px] uppercase tracking-wide text-gray-400 shrink-0">Loại tìm kiếm</span>
            <span className="font-medium text-gray-800 truncate min-w-0 border-l border-gray-200 pl-2">
              {gscSearchMode === 'compare'
                ? `${GSC_SEARCH_TYPE_LABELS[gscCompareTypes.a]} so với ${GSC_SEARCH_TYPE_LABELS[gscCompareTypes.b]}`
                : GSC_SEARCH_TYPE_LABELS[gscSearchType]}
            </span>
          </button>
          <button onClick={handleSync} disabled={syncing || !selectedSite}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50">
            {syncing ? 'Syncing...' : 'Sync Data'}
          </button>
        </>
        {/* Inspect URL toggle button — always visible when site selected */}
        {selectedSite && (
          <button
            type="button"
            title="Kiểm tra URL"
            onClick={() => {
              const next = !inspectOpen;
              setInspectOpen(next);
              if (!next) { setInspectUrl(''); setInspectResult(null); }
            }}
            className={`ml-auto flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors border
              ${inspectOpen
                ? 'bg-[#eef1fb] border-[#c5d3f5] text-[#1558d6]'
                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
            </svg>
            Kiểm tra URL
          </button>
        )}
      </div>

      {/* URL inspect search bar — only when toggled open */}
      {inspectOpen && selectedSite && (
        <form onSubmit={runInspect} className="flex items-center gap-3 bg-[#eef1fb] rounded-full px-4 py-2.5">
          <svg className="w-5 h-5 text-[#1558d6] flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
          </svg>
          <input
            autoFocus
            type="url"
            value={inspectUrl}
            onChange={e => setInspectUrl(e.target.value)}
            placeholder={`Kiểm tra mọi URL trong "${currentGscSiteUrl || 'site của bạn'}"`}
            className="flex-1 bg-transparent text-sm text-gray-700 placeholder-gray-400 outline-none"
          />
          {inspectUrl && (
            <button type="button" onClick={() => { setInspectUrl(''); setInspectResult(null); }}
              className="text-gray-400 hover:text-gray-600 flex-shrink-0">
              <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
              </svg>
            </button>
          )}
          {inspectLoading && (
            <svg className="w-4 h-4 animate-spin text-blue-500 flex-shrink-0" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
          )}
        </form>
      )}

      {/* URL Inspection result — Google GSC style, only when inspect mode active */}
      {inspectOpen && inspectResult && (
        <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-sm">
          {/* Inspected URL breadcrumb */}
          <div className="px-5 pt-4 pb-2 border-b border-gray-100 flex items-center justify-between gap-3">
            <a href={inspectResult.inspectionUrl} target="_blank" rel="noopener noreferrer"
              className="text-[13px] text-[#1a73e8] hover:underline break-all">
              {inspectResult.inspectionUrl}
            </a>
            <button type="button" onClick={() => { setInspectResult(null); setInspectUrl(''); setInspectOpen(false); }}
              className="flex-shrink-0 text-gray-400 hover:text-gray-600">
              <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
              </svg>
            </button>
          </div>

          {/* Section header */}
          <div className="px-5 py-3 flex items-center justify-between">
            <h3 className="text-base font-normal text-gray-900">Kiểm tra URL</h3>
            {(() => {
              const fromApi = inspectResult.inspectionResultLink?.trim();
              const gscLiveHref =
                fromApi && /^https:\/\/search\.google\.com\//i.test(fromApi)
                  ? fromApi
                  : currentGscSiteUrl
                    ? `https://search.google.com/search-console?resource_id=${encodeURIComponent(currentGscSiteUrl)}`
                    : null;
              return gscLiveHref ? (
              <a href={gscLiveHref}
                target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1a73e8] hover:bg-[#1765cc] text-white text-[11px] font-semibold uppercase tracking-wide rounded transition-colors">
                Kiểm tra URL đang hoạt động
              </a>
              ) : null;
            })()}
          </div>

          {/* Main status card */}
          <div className="mx-4 mb-3 border border-gray-200 rounded-xl overflow-hidden">
            <div className="flex items-start gap-4 px-5 py-4">
              {inspectResult.isIndexed ? (
                <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#1e8e3e] flex items-center justify-center mt-0.5">
                  <svg className="w-6 h-6 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              ) : (
                <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#d93025] flex items-center justify-center mt-0.5">
                  <svg className="w-6 h-6 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-medium text-gray-900 leading-snug">
                  {inspectResult.isIndexed ? 'URL nằm trên Google' : 'URL không có trên Google'}
                </p>
                <p className="text-[13px] text-[#1a73e8] mt-1 leading-relaxed">
                  {inspectResult.isIndexed
                    ? 'URL có thể xuất hiện trong kết quả của Google Tìm kiếm với tất cả tính năng nâng cao phù hợp.'
                    : (inspectResult.reasonLabel || 'URL không được lập chỉ mục. Hãy kiểm tra lý do bên dưới.')}
                </p>
              </div>
            </div>
            <div className="border-t border-gray-200 px-5 py-3 flex items-center justify-between">
              <button type="button"
                className="text-[12px] font-semibold text-gray-700 uppercase tracking-wide hover:text-[#1a73e8] transition-colors">
                Xem trang đã thu thập dữ liệu
              </button>
              <div className="flex items-center gap-1 text-[12px] text-gray-500">
                <span>Trang đã thay đổi?</span>
                <button type="button"
                  className="font-semibold text-gray-900 uppercase tracking-wide hover:text-[#1a73e8] transition-colors ml-1">
                  Yêu cầu lập chỉ mục
                </button>
              </div>
            </div>
          </div>

          {/* Detail rows */}
          <div className="mx-4 mb-3 border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-100">
            {[
              { icon: inspectResult.isIndexed, label: 'Lập chỉ mục trang', value: inspectResult.statusLabel || (inspectResult.isIndexed ? 'Trang đã lập chỉ mục' : 'Trang chưa lập chỉ mục') },
              { icon: inspectResult.pageFetchState === 'SUCCESSFUL', label: 'Thu thập dữ liệu', value: formatGscInspectDetail(inspectResult.pageFetchState) },
              { icon: inspectResult.robotsTxtState === 'ALLOWED', label: 'Robots.txt', value: formatGscInspectDetail(inspectResult.robotsTxtState) },
            ].map(row => (
              <div key={row.label} className="flex items-center gap-3 px-5 py-3">
                {row.icon ? (
                  <svg className="w-5 h-5 text-[#1e8e3e] flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10" className="stroke-[#1e8e3e]" strokeWidth="2" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7 13l3 3 7-7" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5 text-[#d93025] flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10" className="stroke-[#d93025]" strokeWidth="2" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 9l-6 6M9 9l6 6" />
                  </svg>
                )}
                <span className="flex-1 text-[13px] text-gray-900">{row.label}</span>
                <span className="text-[13px] text-gray-600">{row.value}</span>
                <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </div>
            ))}
          </div>

          {/* Advanced section */}
          {(inspectResult.lastCrawlTime || inspectResult.canonicalUrl || inspectResult.issues.length > 0) && (
            <div className="mx-4 mb-4">
              <p className="text-[12px] text-[#1a73e8] px-1 mb-2">Trải nghiệm và các tính năng nâng cao</p>
              <div className="border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-100">
                {inspectResult.lastCrawlTime && (
                  <div className="flex items-center gap-3 px-5 py-3">
                    <svg className="w-5 h-5 text-[#1e8e3e] flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <circle cx="12" cy="12" r="10" strokeWidth="2" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M7 13l3 3 7-7" />
                    </svg>
                    <span className="flex-1 text-[13px] text-gray-900">Lần thu thập cuối</span>
                    <span className="text-[13px] text-gray-600">{formatGscInspectDetail(inspectResult.lastCrawlTime)}</span>
                    <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                )}
                {inspectResult.canonicalUrl && (
                  <div className="flex items-center gap-3 px-5 py-3">
                    <svg className="w-5 h-5 text-[#1e8e3e] flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <circle cx="12" cy="12" r="10" strokeWidth="2" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M7 13l3 3 7-7" />
                    </svg>
                    <span className="flex-1 text-[13px] text-gray-900">URL chuẩn (canonical)</span>
                    <span className="text-[13px] text-gray-600 truncate max-w-[240px]">{inspectResult.canonicalUrl}</span>
                    <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                )}
                {inspectResult.issues.length > 0 && inspectResult.issues.map((issue, i) => (
                  <div key={i} className="flex items-center gap-3 px-5 py-3">
                    <svg className="w-5 h-5 text-[#f29900] flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                    </svg>
                    <span className="flex-1 text-[13px] text-gray-900">{issue}</span>
                    <svg className="w-4 h-4 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* History note */}
          {inspectResult.previousIsIndexed != null && (
            <div className="mx-4 mb-4 px-4 py-2.5 bg-gray-50 rounded-xl text-[12px] text-gray-500">
              Lần kiểm tra trước:{' '}
              {inspectResult.previousIsIndexed
                ? <span className="text-[#1e8e3e] font-medium">Đã lập chỉ mục</span>
                : <span className="text-[#d93025] font-medium">Chưa lập chỉ mục</span>}
              {inspectResult.previousInspectedAtUtc && (
                <span className="ml-1 text-gray-400">({new Date(inspectResult.previousInspectedAtUtc).toLocaleString('vi-VN')})</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* KPI cards */}
      {tab === 'overview' && summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {gscSearchMode === 'compare' && summaryCompare
            ? [
                {
                  label: 'Total Clicks',
                  a: fmtNum(summary.totalClicks),
                  b: fmtNum(summaryCompare.totalClicks),
                },
                {
                  label: 'Total Impressions',
                  a: fmtNum(summary.totalImpressions),
                  b: fmtNum(summaryCompare.totalImpressions),
                },
                {
                  label: 'Avg CTR',
                  a: fmtPct(summary.avgCtr),
                  b: fmtPct(summaryCompare.avgCtr),
                },
                {
                  label: 'Avg Position',
                  a: fmtPos(summary.avgPosition),
                  b: fmtPos(summaryCompare.avgPosition),
                },
              ].map(kpi => (
                <div key={kpi.label} className="bg-white rounded-2xl border border-gray-100 p-5">
                  <p className="text-sm text-gray-500">{kpi.label}</p>
                  <div className="mt-2 space-y-1">
                    <p className="text-lg font-bold text-gray-900">
                      <span className="text-blue-600">{kpi.a}</span>
                      <span className="text-gray-400 font-normal text-sm mx-1">·</span>
                      <span className="text-amber-700">{kpi.b}</span>
                    </p>
                    <p className="text-[10px] text-gray-400">
                      {GSC_SEARCH_TYPE_LABELS[gscCompareTypes.a]} / {GSC_SEARCH_TYPE_LABELS[gscCompareTypes.b]}
                    </p>
                  </div>
                </div>
              ))
            : [
                { label: 'Total Clicks', value: fmtNum(summary.totalClicks), change: summary.clicksChangePct },
                { label: 'Total Impressions', value: fmtNum(summary.totalImpressions) },
                { label: 'Avg CTR', value: fmtPct(summary.avgCtr) },
                { label: 'Avg Position', value: fmtPos(summary.avgPosition) },
              ].map(kpi => {
                const seriesKey = GSC_KPI_LABEL_TO_SERIES[kpi.label];
                const onChart = seriesKey ? overviewSeriesVisible[seriesKey] : false;
                return (
                <button
                  key={kpi.label}
                  type="button"
                  aria-pressed={!!onChart}
                  title="Nhấn để bật hoặc tắt đường tương ứng trên biểu đồ bên dưới."
                  className={`text-left rounded-2xl border p-5 transition-colors w-full
                    ${onChart ? 'border-blue-200 bg-blue-50/40 ring-2 ring-[#1a73e8]/25 shadow-sm' : 'border-gray-100 bg-white hover:border-gray-200 hover:bg-gray-50/80'}`}
                  onClick={() => {
                    if (!seriesKey) return;
                    setOverviewSeriesVisible(prev => {
                      const next = { ...prev, [seriesKey]: !prev[seriesKey] };
                      return Object.values(next).some(Boolean) ? next : prev;
                    });
                  }}
                >
                  <span className="flex items-start justify-between gap-2">
                    <p className="text-sm text-gray-500">{kpi.label}</p>
                    {seriesKey ? (
                      <span className={`shrink-0 mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded border text-[10px] font-bold
                        ${onChart ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-400'}`} aria-hidden>
                        {onChart ? '✓' : ''}
                      </span>
                    ) : null}
                  </span>
                  <p className="text-2xl font-bold text-gray-900 mt-1">{kpi.value}</p>
                  {kpi.change !== undefined && (
                    <span className={`inline-block mt-1 text-xs font-medium ${kpi.change >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                      {kpi.change >= 0 ? '+' : ''}{kpi.change}% vs prev period
                    </span>
                  )}
                </button>
                );
              })}
        </div>
      )}

      {/* Chart */}
      {tab === 'overview' && summary && ((gscSearchMode === 'filter' && summary.daily.length > 0) || (gscSearchMode === 'compare' && compareLineChartModel && compareLineChartModel.keys.length > 0)) && (
        <div className="bg-white rounded-2xl border border-gray-100 p-6 sm:p-7">
          <h3 className="font-semibold text-gray-800 mb-1">
            {gscSearchMode === 'compare'
              ? (dateRange === '24h' ? 'So sánh lượt nhấp (~24h, PT)' : 'So sánh lượt nhấp theo ngày')
              : (dateRange === '24h'
                ? `Clicks & Impressions — ${GSC_SEARCH_TYPE_LABELS[gscSearchType]} (~24h, PT)`
                : `Clicks & Impressions theo ngày — ${GSC_SEARCH_TYPE_LABELS[gscSearchType]}`)}
          </h3>
          {dateRange === '24h' && (
            <p className="text-xs text-gray-500 mb-3">Giờ theo múi Search Analytics API (Pacific). Có thể lệch vài giờ so với GSC UI "theo giờ địa phương".</p>
          )}
          {gscSearchMode === 'filter' && (
            <p className="text-xs text-gray-500 mb-3">
              <strong>Gợi ý:</strong> nhấn các thẻ chỉ số phía trên để chọn chỉ những đường hiển thị (✓ đang hiện trên biểu đồ). Mặc định: Clicks và Impressions. Có thể bật thêm CTR (đường nét đứt, cam) và vị trí trung bình (tím).
              {' '}Mỗi nhóm có scale độc lập theo cực đại của dữ liệu ngày / giờ trong khoảng đang xem — loại <strong>{GSC_SEARCH_TYPE_LABELS[gscSearchType]}</strong>.
            </p>
          )}
          {gscSearchMode === 'filter' && gscSearchType !== 'web' && (
            <p className="text-xs text-amber-800/90 mb-3">
              Đang xem loại <strong>{gscSearchType}</strong> (API trực tiếp). Các tab Thương hiệu / Suy giảm / Cannibalization vẫn dùng dữ liệu Web đã sync nếu có.
            </p>
          )}
          {gscSearchMode === 'compare' && (
            <p className="text-xs text-gray-600 mb-3">
              Biểu đồ đường: lượt nhấp (clicks) cho hai loại tìm kiếm đã chọn. Bảng Daily Data bên dưới theo <strong>{GSC_SEARCH_TYPE_LABELS[gscCompareTypes.a]}</strong>.
            </p>
          )}
          {gscSearchMode === 'compare' && compareLineChartModel ? (
            <div className="min-h-[148px]">
              <CompareGscClicksLineChart
                keys={compareLineChartModel.keys}
                labelAt={compareLineChartModel.labelAt}
                seriesA={{
                  label: GSC_SEARCH_TYPE_LABELS[gscCompareTypes.a],
                  color: '#2563eb',
                  getClicks: k => compareLineChartModel.mapA.get(k)?.clicks ?? 0,
                  getImpressions: k => compareLineChartModel.mapA.get(k)?.impressions ?? 0,
                }}
                seriesB={{
                  label: GSC_SEARCH_TYPE_LABELS[gscCompareTypes.b],
                  color: '#d97706',
                  getClicks: k => compareLineChartModel.mapB.get(k)?.clicks ?? 0,
                  getImpressions: k => compareLineChartModel.mapB.get(k)?.impressions ?? 0,
                }}
              />
            </div>
          ) : (
            <div className="min-h-[260px]">
              <GscDualLineChart
                sortedDaily={sortedOverviewDaily}
                seriesLabel={GSC_SEARCH_TYPE_LABELS[gscSearchType]}
                seriesVisible={overviewSeriesVisible}
              />
            </div>
          )}
        </div>
      )}

      {/* Tab content wrapper */}
      {selectedSite && (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
          <div className="flex flex-wrap items-center justify-end gap-2 px-3 py-2 border-b border-gray-100">
            <div className="flex flex-wrap gap-2 px-3 pb-2 sm:pb-0">
              <button type="button" onClick={exportCurrentCsv} disabled={!canExportCurrent}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
                Xuất CSV
              </button>
              <button type="button" onClick={exportCurrentXlsx} disabled={!canExportCurrent}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
                Xuất Excel
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {tab === 'overview' && !summary && loading && (
              <div className="text-center py-8 text-gray-400 text-sm">Loading analytics…</div>
            )}
            {tab === 'overview' && !summary && !loading && (
              <div className="text-center py-8 text-gray-400 text-sm">No analytics yet. Use <strong>Sync Data</strong> above.</div>
            )}
            {tab === 'overview' && summary && (
              <div>
                {gscSearchMode === 'compare' && (
                  <p className="text-xs text-gray-500 px-4 py-3 border-b border-gray-50 bg-gray-50/50">
                    Bảng theo <strong className="text-gray-800">{GSC_SEARCH_TYPE_LABELS[gscCompareTypes.a]}</strong> (chuỗi xanh trên biểu đồ). Chuỗi thứ hai chỉ hiển thị trên biểu đồ so sánh.
                  </p>
                )}
                <table className="w-full text-sm">
                <thead className="bg-gray-50"><tr>
                  {[overviewDailyHasHour ? 'Date (PT hour)' : 'Date', 'Clicks', 'Impressions', 'CTR', 'Position'].map(h => <th key={h} className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {sortedOverviewDaily.slice().reverse().map(d => (
                    <tr key={gscDailyRowKey(d)} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 text-gray-700">{gscDailyRowLabel(d)}</td>
                      <td className="px-4 py-2.5 font-medium">{fmtNum(d.clicks)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtNum(d.impressions)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtPct(d.ctr)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtPos(d.position)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}

            {tab === 'queries' && !summary && loading && (
              <div className="text-center py-8 text-gray-400 text-sm">Loading…</div>
            )}
            {tab === 'queries' && !summary && !loading && (
              <div className="text-center py-8 text-gray-400 text-sm">Sync data to see top queries.</div>
            )}
            {tab === 'queries' && summary && (
              <table className="w-full text-sm">
                <thead className="bg-gray-50"><tr>
                  {['Query', 'Clicks', 'Impressions', 'CTR', 'Position'].map(h => <th key={h} className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {summary.topQueries.map((q, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 text-gray-700 max-w-xs truncate">{q.query}</td>
                      <td className="px-4 py-2.5 font-medium">{fmtNum(q.clicks)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtNum(q.impressions)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtPct(q.ctr)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtPos(q.position)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'pages' && !summary && loading && (
              <div className="text-center py-8 text-gray-400 text-sm">Loading…</div>
            )}
            {tab === 'pages' && !summary && !loading && (
              <div className="text-center py-8 text-gray-400 text-sm">Sync data to see top pages.</div>
            )}
            {tab === 'pages' && summary && (
              <table className="w-full text-sm">
                <thead className="bg-gray-50"><tr>
                  {['Page', 'Clicks', 'Impressions', 'CTR', 'Position'].map(h => <th key={h} className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {summary.topPages.map((p, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 text-blue-600 text-xs max-w-xs truncate">{p.page}</td>
                      <td className="px-4 py-2.5 font-medium">{fmtNum(p.clicks)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtNum(p.impressions)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtPct(p.ctr)}</td>
                      <td className="px-4 py-2.5 text-gray-600">{fmtPos(p.position)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'insights' && !summary && loading && (
              <div className="text-center py-8 text-gray-400 text-sm">Loading…</div>
            )}
            {tab === 'insights' && !summary && !loading && (
              <div className="text-center py-8 text-gray-400 text-sm">Sync dữ liệu để xem SEO insights.</div>
            )}
            {tab === 'insights' && summary && (
              <div className="p-4 space-y-8">
                <p className="text-xs text-gray-500 leading-relaxed">
                  So sánh với <strong>kỳ trước cùng độ dài</strong> (ngay trước khoảng thời gian đang chọn). Vị trí trung bình cao hơn = thứ hạng tệ hơn.
                </p>

                {(summary.seoInsights?.length ?? 0) > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold text-gray-800 mb-3">Action list</h4>
                    <ul className="space-y-3">
                      {summary.seoInsights!.map((ins, i) => (
                        <li key={`${ins.code}-${i}`} className="rounded-xl border border-amber-100 bg-amber-50/60 px-4 py-3">
                          <p className="text-sm font-medium text-amber-900">{ins.title}</p>
                          <p className="text-xs text-gray-700 mt-1 leading-relaxed">{ins.detail}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <h4 className="text-sm font-semibold text-gray-800 mb-2">Queries losing rank</h4>
                  {(summary.queriesDeclining?.length ?? 0) === 0 ? (
                    <p className="text-xs text-gray-400 py-4">Không phát hiện query nào đang giảm hạng (cần dữ liệu ở cả hai kỳ và ≥50 impressions).</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50"><tr>
                        {['Query', 'Prev pos', 'Current pos', 'Δ worse', 'Clicks', 'Impr.'].map(h => (
                          <th key={h} className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
                        ))}
                      </tr></thead>
                      <tbody className="divide-y divide-gray-50">
                        {summary.queriesDeclining!.map((q, i) => (
                          <tr key={i} className="hover:bg-gray-50">
                            <td className="px-4 py-2.5 text-gray-800 max-w-xs truncate" title={q.query}>{q.query}</td>
                            <td className="px-4 py-2.5 text-gray-600">{fmtPos(q.previousAvgPosition)}</td>
                            <td className="px-4 py-2.5 text-gray-600">{fmtPos(q.currentAvgPosition)}</td>
                            <td className="px-4 py-2.5 text-red-600 font-medium">+{fmtPos(q.positionWorsenedBy)}</td>
                            <td className="px-4 py-2.5">{fmtNum(q.currentClicks)}</td>
                            <td className="px-4 py-2.5 text-gray-600">{fmtNum(q.currentImpressions)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-gray-800 mb-2">High impressions, low CTR — queries</h4>
                  <p className="text-xs text-gray-500 mb-2">CTR below site benchmark for this date range; good candidates to improve title and snippet.</p>
                  {(summary.lowCtrQueries?.length ?? 0) === 0 ? (
                    <p className="text-xs text-gray-400 py-4">Không có URL nào đáp ứng điều kiện trong kỳ này.</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50"><tr>
                        {['Query', 'Impressions', 'Clicks', 'CTR', 'Pos.', 'Site CTR'].map(h => (
                          <th key={h} className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
                        ))}
                      </tr></thead>
                      <tbody className="divide-y divide-gray-50">
                        {summary.lowCtrQueries!.map((q, i) => (
                          <tr key={i} className="hover:bg-gray-50">
                            <td className="px-4 py-2.5 text-gray-800 max-w-xs truncate">{q.query}</td>
                            <td className="px-4 py-2.5">{fmtNum(q.impressions)}</td>
                            <td className="px-4 py-2.5">{fmtNum(q.clicks)}</td>
                            <td className="px-4 py-2.5 text-orange-600">{fmtPct(q.ctr)}</td>
                            <td className="px-4 py-2.5 text-gray-600">{fmtPos(q.avgPosition)}</td>
                            <td className="px-4 py-2.5 text-gray-500">{fmtPct(q.siteCtrBenchmark)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-gray-800 mb-2">High impressions, low CTR — pages</h4>
                  {(summary.lowCtrPages?.length ?? 0) === 0 ? (
                    <p className="text-xs text-gray-400 py-4">Không có URL nào đáp ứng điều kiện trong kỳ này.</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50"><tr>
                        {['Page', 'Impressions', 'Clicks', 'CTR', 'Pos.', 'Site CTR'].map(h => (
                          <th key={h} className="text-left px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">{h}</th>
                        ))}
                      </tr></thead>
                      <tbody className="divide-y divide-gray-50">
                        {summary.lowCtrPages!.map((p, i) => (
                          <tr key={i} className="hover:bg-gray-50">
                            <td className="px-4 py-2.5 text-blue-600 text-xs max-w-md truncate" title={p.page ?? ''}>{p.page}</td>
                            <td className="px-4 py-2.5">{fmtNum(p.impressions)}</td>
                            <td className="px-4 py-2.5">{fmtNum(p.clicks)}</td>
                            <td className="px-4 py-2.5 text-orange-600">{fmtPct(p.ctr)}</td>
                            <td className="px-4 py-2.5 text-gray-600">{fmtPos(p.avgPosition)}</td>
                            <td className="px-4 py-2.5 text-gray-500">{fmtPct(p.siteCtrBenchmark)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {tab === 'brand' && (
              <div className="p-4 space-y-4">
                <div className="flex flex-wrap gap-2 items-end">
                  <div className="flex-1 min-w-[280px]">
                    <label className="block text-xs font-medium text-gray-600 mb-1">Brand keywords (phân cách bằng dấu phẩy)</label>
                    <input value={brandKeywords} onChange={e => setBrandKeywords(e.target.value)}
                      placeholder="apple, iphone, mac..." className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" />
                  </div>
                  <button type="button" disabled={brandLoading || !selectedSite}
                    onClick={async () => {
                      setBrandLoading(true);
                      try {
                        const { from, to } = getGscSummaryDateBounds(dateRange, customFrom, customTo, reportingTz);
                        const res = await api.get(`/marketing/gsc/brand-analysis/${selectedSite}`, { params: { from, to, brandKeywords } });
                        setBrandData(res.data);
                      } catch { toast.error('Brand analysis failed'); } finally { setBrandLoading(false); }
                    }}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50">
                    {brandLoading ? 'Loading…' : 'Analyse'}
                  </button>
                </div>
                {brandData && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {[
                        { label: 'Branded clicks', value: brandData.brandedClicks.toLocaleString() },
                        { label: 'Branded impressions', value: brandData.brandedImpressions.toLocaleString() },
                        { label: 'Non-brand clicks', value: brandData.nonBrandedClicks.toLocaleString() },
                        { label: 'Non-brand impressions', value: brandData.nonBrandedImpressions.toLocaleString() },
                      ].map(k => (
                        <div key={k.label} className="bg-gray-50 rounded-xl p-3">
                          <p className="text-xs text-gray-500">{k.label}</p>
                          <p className="text-lg font-bold text-gray-900">{k.value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs font-semibold text-gray-600 mb-2">Top Branded Queries</p>
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50"><tr><th className="px-3 py-2 text-left text-xs text-gray-500">Query</th><th className="px-3 py-2 text-right text-xs text-gray-500">Clicks</th><th className="px-3 py-2 text-right text-xs text-gray-500">Pos</th></tr></thead>
                          <tbody className="divide-y divide-gray-50">
                            {brandData.topBrandedQueries.map((q, i) => (
                              <tr key={i} className="hover:bg-gray-50"><td className="px-3 py-2 truncate max-w-[200px]">{q.query}</td><td className="px-3 py-2 text-right">{q.clicks}</td><td className="px-3 py-2 text-right text-gray-500">{q.position.toFixed(1)}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-gray-600 mb-2">Top Non-Branded Queries</p>
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50"><tr><th className="px-3 py-2 text-left text-xs text-gray-500">Query</th><th className="px-3 py-2 text-right text-xs text-gray-500">Clicks</th><th className="px-3 py-2 text-right text-xs text-gray-500">Pos</th></tr></thead>
                          <tbody className="divide-y divide-gray-50">
                            {brandData.topNonBrandedQueries.map((q, i) => (
                              <tr key={i} className="hover:bg-gray-50"><td className="px-3 py-2 truncate max-w-[200px]">{q.query}</td><td className="px-3 py-2 text-right">{q.clicks}</td><td className="px-3 py-2 text-right text-gray-500">{q.position.toFixed(1)}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'decay' && (
              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-600">Trang giảm clicks &gt;15% so với kỳ trước cùng độ dài.</p>
                  <button type="button" disabled={decayLoading || !selectedSite}
                    onClick={() => {
                      setDecayLoading(true);
                      api.get(`/marketing/gsc/content-decay/${selectedSite}`, { params: { days: getGscDecayDayParam(dateRange) } })
                        .then(r => setDecayData(r.data.decayingPages ?? []))
                        .catch(() => toast.error('Content decay analysis failed'))
                        .finally(() => setDecayLoading(false));
                    }}
                    className="px-4 py-2 bg-orange-600 text-white rounded-lg text-sm hover:bg-orange-700 disabled:opacity-50">
                    {decayLoading ? 'Đang phân tích…' : 'Làm mới'}
                  </button>
                </div>
                {decayLoading && <p className="text-sm text-gray-400 py-8 text-center">Đang phân tích dữ liệu…</p>}
                {!decayLoading && decayData.length === 0 && (
                  <p className="text-sm text-gray-400 py-8 text-center">Không phát hiện trang suy giảm trong kỳ này (cần ít nhất hai kỳ có dữ liệu và mức giảm &gt;15%).</p>
                )}
                {decayData.length > 0 && (
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50"><tr>
                      <th className="px-4 py-2.5 text-left text-xs text-gray-500 font-semibold">Page</th>
                      <th className="px-4 py-2.5 text-right text-xs text-gray-500 font-semibold">Kỳ hiện tại</th>
                      <th className="px-4 py-2.5 text-right text-xs text-gray-500 font-semibold">Kỳ trước</th>
                      <th className="px-4 py-2.5 text-right text-xs text-gray-500 font-semibold">Thay đổi</th>
                      <th className="px-4 py-2.5 text-right text-xs text-gray-500 font-semibold">Pos hiện tại</th>
                    </tr></thead>
                    <tbody className="divide-y divide-gray-50">
                      {decayData.map((r, i) => (
                        <tr key={i} className="hover:bg-gray-50">
                          <td className="px-4 py-2.5 text-blue-700 text-xs truncate max-w-xs" title={r.page}>{r.page}</td>
                          <td className="px-4 py-2.5 text-right">{r.currentClicks.toLocaleString()}</td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{r.previousClicks.toLocaleString()}</td>
                          <td className="px-4 py-2.5 text-right font-medium text-red-600">{r.clicksChangePct.toFixed(1)}%</td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{r.currentAvgPosition.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {tab === 'cannibalization' && (
              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-600">Keyword có từ 2 URL trở lên cùng cạnh tranh (impressions ≥ 50).</p>
                  <button type="button" disabled={cannibLoading || !selectedSite}
                    onClick={() => {
                      setCannibLoading(true);
                      const { from, to } = getGscSummaryDateBounds(dateRange, customFrom, customTo, reportingTz);
                      api.get(`/marketing/gsc/cannibalization/${selectedSite}`, { params: { from, to } })
                        .then(r => setCannibData(r.data.groups ?? []))
                        .catch(() => toast.error('Cannibalization analysis failed'))
                        .finally(() => setCannibLoading(false));
                    }}
                    className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-700 disabled:opacity-50">
                    {cannibLoading ? 'Đang phân tích…' : 'Làm mới'}
                  </button>
                </div>
                {cannibLoading && <p className="text-sm text-gray-400 py-8 text-center">Đang phân tích dữ liệu…</p>}
                {!cannibLoading && cannibData.length === 0 && (
                  <p className="text-sm text-gray-400 py-8 text-center">Không phát hiện keyword cannibalization trong kỳ này (cần keyword có ≥50 impressions xuất hiện trên từ 2 URL khác nhau).</p>
                )}
                {cannibData.length > 0 && (
                  <div className="space-y-3">
                    {cannibData.map((g, i) => (
                      <div key={i} className="border border-amber-100 rounded-xl p-3 bg-amber-50/40">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="font-medium text-sm text-gray-900">"{g.query}"</span>
                          <span className="text-xs text-gray-500">{g.competingUrls.length} URLs · {g.totalImpressions.toLocaleString()} impr.</span>
                        </div>
                        <div className="space-y-1">
                          {g.competingUrls.map((u, j) => (
                            <div key={j} className="flex items-center gap-3 text-xs">
                              <span className="text-blue-700 truncate flex-1" title={u.page}>{u.page}</span>
                              <span className="text-gray-500 shrink-0">Pos {u.avgPosition}</span>
                              <span className="text-gray-700 shrink-0">{u.clicks} clicks</span>
                              <span className="text-gray-400 shrink-0">{u.impressions.toLocaleString()} impr.</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'indexing' && (
              <div className="p-4 space-y-6">
                {indexDrillReason ? (
                  /* ═══════════════ DRILL-DOWN VIEW ═══════════════ */
                  <div className="space-y-5">
                    {/* breadcrumb */}
                    <nav className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                      <button type="button" className="flex items-center gap-1 text-blue-600 hover:underline font-medium" onClick={() => setIndexDrillReason(null)}>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/></svg>
                        Lập chỉ mục trang
                      </button>
                      <span className="text-gray-300">/</span>
                      <span className="text-gray-700 font-medium truncate max-w-[min(100%,44rem)]">{indexDrillReason}</span>
                    </nav>

                    {indexDrillLoading && !indexDrillData ? (
                      <div className="flex items-center gap-2 text-sm text-gray-400 py-10"><svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Đang tải chi tiết…</div>
                    ) : indexDrillData ? (
                      <>
                        {/* action bar */}
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                            onClick={() => {
                              const rows = indexDrillData.urls.map(r => [r.url, r.lastCrawlTime ?? '', r.inspectedAtUtc]);
                              gscDownloadCsv(`index_reason_${indexDrillData.reason.slice(0, 40).replace(/[^\w]+/g, '_')}_p${indexDrillData.page}.csv`, ['URL', 'LastCrawlTime', 'InspectedAtUtc'], rows);
                              toast.success('Đã tải CSV');
                            }}
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                            Xuất CSV
                          </button>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-600 text-white hover:bg-blue-700"
                            onClick={() => {
                              const qs = new URLSearchParams({ tab: 'indexing', reason: indexDrillReason, page: String(indexDrillPage) });
                              void navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}?${qs}`).then(() => toast.success('Đã sao chép liên kết')).catch(() => toast.error('Không sao chép được'));
                            }}
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
                            Chia sẻ
                          </button>
                        </div>

                        {/* reason info card — GSC style */}
                        <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
                          <div className="bg-gradient-to-r from-slate-50 to-gray-50 px-5 py-4 border-b border-gray-100 flex items-start gap-3">
                            <div className="shrink-0 mt-0.5 w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
                              <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                            </div>
                            <div className="min-w-0 flex-1">
                              <h2 className="text-base font-semibold text-gray-900 leading-snug">{indexDrillData.reason}</h2>
                              <p className="text-sm text-gray-600 mt-1 leading-relaxed">{indexDrillData.summaryLine}</p>
                              {indexDrillData.learnMoreUrl && (
                                <a href={indexDrillData.learnMoreUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 mt-2 text-xs font-semibold text-blue-600 hover:underline">
                                  Tìm hiểu thêm
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                                </a>
                              )}
                            </div>
                          </div>
                          <div className="p-5 flex flex-col sm:flex-row sm:items-start gap-5">
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-1">Phát hiện sớm nhất</p>
                              <p className="text-sm font-semibold text-gray-900">
                                {indexDrillData.firstDetectedUtc ? new Date(indexDrillData.firstDetectedUtc).toLocaleDateString('vi-VN', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}
                              </p>
                              <p className="text-[11px] text-gray-400 mt-0.5">Theo dữ liệu URL Inspection đã lưu</p>
                            </div>
                            <div className="shrink-0 flex flex-col items-stretch sm:items-end gap-2 sm:min-w-[280px]">
                              <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Xác thực khắc phục</p>
                              <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-[11px] text-gray-600 leading-relaxed">
                                Nút <strong>"Validate Fix"</strong> trong GSC không có API công khai. Để xác thực, hãy mở{' '}
                                {currentGscSiteUrl ? (
                                  <button type="button" className="text-blue-600 hover:underline font-medium" onClick={() => window.open(`https://search.google.com/search-console/index?resource_id=${encodeURIComponent(currentGscSiteUrl)}`, '_blank', 'noopener,noreferrer')}>Google Search Console</button>
                                ) : 'Google Search Console'}{' '}và nhấn <em>Validate Fix</em> trực tiếp.
                              </div>
                              <button
                                type="button"
                                disabled={bulkRunning || (indexDrillData.urls.length === 0)}
                                onClick={() => { const urls = indexDrillData.urls.map(r => r.url).slice(0, 100); void runBulkInspect(urls); }}
                                className="inline-flex items-center justify-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-lg bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-45 transition-colors"
                              >
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                                {bulkRunning ? 'Đang gọi API…' : 'Kiểm tra lại qua URL Inspection API (tối đa 100 URL)'}
                              </button>
                              <p className="text-[10px] text-gray-400 text-right leading-relaxed">{indexDrillData.apiNote}</p>
                            </div>
                          </div>
                        </div>

                        {/* affected count + chart */}
                        <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden p-5">
                          <div className="flex items-end justify-between mb-4">
                            <div>
                              <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-1">Trang bị ảnh hưởng</p>
                              <p className="text-4xl font-semibold text-gray-900 tabular-nums leading-none">{fmtNum(indexDrillData.totalUrls)}</p>
                            </div>
                            {indexDrillData.dailyAffected.length > 0 && (
                              <p className="text-[11px] text-gray-400">14 ngày gần nhất</p>
                            )}
                          </div>
                          {indexDrillData.dailyAffected.length > 0 ? (
                            <div className="h-44 w-full min-w-0">
                              <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={indexDrillData.dailyAffected.map(d => ({ label: formatIndexChartTick(d.date), c: d.affectedCount }))} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                                  <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} width={28} axisLine={false} tickLine={false} />
                                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }} formatter={(v: number) => [fmtNum(v), 'URL bị ảnh hưởng']} />
                                  <Bar dataKey="c" fill="#ef4444" radius={[3, 3, 0, 0]} name="URL bị ảnh hưởng" />
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                          ) : (
                            <p className="text-xs text-gray-400 py-4 text-center">Chưa có chuỗi ngày từ lịch sử inspection cho lý do này.</p>
                          )}
                        </div>

                        {/* URL table */}
                        <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-gray-100">
                            <h3 className="text-sm font-semibold text-gray-900">Danh sách URL bị ảnh hưởng</h3>
                            <div className="flex flex-wrap items-center gap-3">
                              <a href="https://support.google.com/webmasters/answer/9012289" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                                Hướng dẫn Request Indexing
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                              </a>
                              {currentGscSiteUrl && (
                                <button type="button" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline" onClick={() => window.open(`https://search.google.com/search-console?resource_id=${encodeURIComponent(currentGscSiteUrl)}`, '_blank', 'noopener,noreferrer')}>
                                  Mở Search Console
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-100 flex items-start gap-2">
                            <svg className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z"/></svg>
                            <p className="text-[11px] text-amber-800 leading-relaxed"><strong>"Validate Fix"</strong> và <strong>"Request Indexing"</strong> đầy đủ chỉ khả dụng trên giao diện GSC. <strong>Inspect (API)</strong> ở đây gọi URL Inspection API để cập nhật trạng thái mới nhất.</p>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead className="bg-gray-50/80">
                                <tr>
                                  <th className="text-left px-5 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">URL</th>
                                  <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Lần thu thập cuối</th>
                                  <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Đã inspect lúc</th>
                                  <th className="text-right px-5 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Thao tác</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-50">
                                {indexDrillData.urls.map(row => (
                                  <tr key={row.id} className="hover:bg-blue-50/30 align-top transition-colors">
                                    <td className="px-5 py-3 text-xs text-blue-700 break-all max-w-md">
                                      <a href={row.url} target="_blank" rel="noopener noreferrer" className="hover:underline leading-relaxed">{row.url}</a>
                                    </td>
                                    <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">{row.lastCrawlTime ? formatGscInspectDetail(row.lastCrawlTime) : <span className="text-gray-400">—</span>}</td>
                                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{new Date(row.inspectedAtUtc).toLocaleString('vi-VN')}</td>
                                    <td className="px-5 py-3 text-right">
                                      <div className="inline-flex flex-wrap gap-2 justify-end">
                                        <button type="button" disabled={inspectLoading} className="text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline disabled:opacity-40 whitespace-nowrap" onClick={() => void runInspectQuick(row.url)}>Inspect (API)</button>
                                        {currentGscSiteUrl && (
                                          <button type="button" className="text-xs font-medium text-gray-500 hover:text-gray-700 hover:underline whitespace-nowrap" onClick={() => window.open(`https://search.google.com/search-console?resource_id=${encodeURIComponent(currentGscSiteUrl)}`, '_blank', 'noopener,noreferrer')}>Mở GSC</button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100">
                            <span className="text-xs text-gray-500">Trang {indexDrillData.page} · <strong>{fmtNum(indexDrillData.totalUrls)}</strong> URL</span>
                            <div className="flex gap-1.5">
                              <button type="button" disabled={indexDrillPage <= 1} onClick={() => setIndexDrillPage(p => Math.max(1, p - 1))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40">
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/></svg>
                                Trước
                              </button>
                              <button type="button" disabled={indexDrillPage * indexDrillData.pageSize >= indexDrillData.totalUrls} onClick={() => setIndexDrillPage(p => p + 1)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40">
                                Sau
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
                              </button>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="text-center py-12 text-gray-400">
                        <svg className="w-8 h-8 mx-auto mb-2 text-gray-200" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                        <p className="text-sm">Không có dữ liệu cho lý do này.</p>
                      </div>
                    )}
                  </div>
                ) : (
                  /* ═══════════════ OVERVIEW ═══════════════ */
                  <>
                {/* page header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900">Lập chỉ mục trang</h3>
                    <p className="text-xs text-gray-500 mt-1">Dữ liệu từ URL Inspection API lưu trong XPost. Nhấn vào thẻ danh mục để lọc URL bên dưới.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {currentGscSiteUrl && (
                      <a
                        href={`https://search.google.com/search-console/index?resource_id=${encodeURIComponent(currentGscSiteUrl)}`}
                        target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 transition-colors"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                        Mở Google Search Console
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => { void loadIndexOverview(); void loadIndexNotIndexedReasons(); void loadIndexUrls(indexPage, statusFilter); }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 hover:text-gray-900 px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 transition-colors"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                      Làm mới
                    </button>
                  </div>
                </div>

                {indexOverviewLoading && !indexOverview ? (
                  <div className="flex items-center gap-2 text-sm text-gray-400 py-10"><svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Đang tải…</div>
                ) : indexOverview ? (
                  <>
                    {(indexOverview.warnings?.length ?? 0) > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex gap-3">
                        <svg className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z"/></svg>
                        <div className="space-y-0.5">
                          {indexOverview.warnings.map((w, i) => <p key={i} className="text-xs text-amber-900">{w}</p>)}
                        </div>
                      </div>
                    )}

                    {/* ── 4-category status bar — GSC style ── */}
                    <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
                      <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-gray-100">
                        {([
                          { key: 'error',    label: 'Lỗi',                  count: indexCategoryBreakdown.errCount,      color: 'red',   dot: 'bg-red-500',    active: indexValidationFilter === 'error',    desc: 'Không thu thập được' },
                          { key: 'warn',     label: 'Cảnh báo',             count: indexCategoryBreakdown.warnCount,     color: 'amber', dot: 'bg-amber-400',  active: indexValidationFilter === 'warn',     desc: 'Hợp lệ có vấn đề' },
                          { key: 'indexed',  label: 'Đã lập chỉ mục',       count: indexCategoryBreakdown.indexedCount,  color: 'green', dot: 'bg-green-500',  active: indexValidationFilter === 'indexed',  desc: `${indexOverview.indexPercent.toFixed(1)}% tổng URL` },
                          { key: 'excluded', label: 'Bị loại trừ',          count: indexCategoryBreakdown.excludedCount, color: 'gray',  dot: 'bg-gray-400',   active: indexValidationFilter === 'excluded', desc: 'noindex · robots · canonical' },
                        ] as const).map(cat => (
                          <button
                            key={cat.key}
                            type="button"
                            onClick={() => {
                              const next = cat.active ? null : cat.key;
                              setIndexValidationFilter(next);
                              if (cat.key === 'indexed') { setStatusFilter(next ? 'indexed' : 'all'); }
                              else { setStatusFilter(next ? 'notIndexed' : 'all'); }
                              setIndexPage(1);
                              setTimeout(() => indexingUrlListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
                            }}
                            className={`group text-left p-4 transition-all focus:outline-none ${cat.active ? `bg-${cat.color}-50 ring-2 ring-inset ring-${cat.color}-400` : 'hover:bg-gray-50'}`}
                          >
                            <div className="flex items-center gap-1.5 mb-2">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${cat.dot}`} />
                              <span className={`text-xs font-semibold ${cat.active ? `text-${cat.color}-700` : 'text-gray-600'}`}>{cat.label}</span>
                              {cat.active && <span className="ml-auto text-[10px] text-gray-400">✕ bỏ lọc</span>}
                            </div>
                            <p className={`text-3xl font-bold tabular-nums leading-none ${cat.color === 'red' ? 'text-red-700' : cat.color === 'amber' ? 'text-amber-700' : cat.color === 'green' ? 'text-green-700' : 'text-gray-700'}`}>{fmtNum(cat.count)}</p>
                            <p className="text-[10px] text-gray-400 mt-1 truncate">{cat.desc}</p>
                          </button>
                        ))}
                      </div>
                      {/* stacked fill bar */}
                      {indexOverview.totalTracked > 0 && (
                        <div className="px-4 pb-3 pt-1 border-t border-gray-50">
                          <div className="flex h-1.5 rounded-full overflow-hidden bg-gray-100 gap-px">
                            <div className="bg-red-400 h-full transition-all" style={{ width: `${((indexCategoryBreakdown.errCount / indexOverview.totalTracked) * 100).toFixed(1)}%` }} />
                            <div className="bg-amber-400 h-full transition-all" style={{ width: `${((indexCategoryBreakdown.warnCount / indexOverview.totalTracked) * 100).toFixed(1)}%` }} />
                            <div className="bg-green-500 h-full transition-all" style={{ width: `${indexOverview.indexPercent.toFixed(1)}%` }} />
                            <div className="bg-gray-300 h-full transition-all" style={{ width: `${((indexCategoryBreakdown.excludedCount / indexOverview.totalTracked) * 100).toFixed(1)}%` }} />
                          </div>
                          <div className="flex items-center justify-between mt-1 text-[10px] text-gray-400">
                            <span>{fmtNum(indexOverview.totalTracked)} URL đã kiểm tra</span>
                            {indexOverview.indexPercentYesterday != null && (
                              <span>Hôm qua {indexOverview.indexPercentYesterday.toFixed(1)}% indexed
                                {indexOverview.indexPercentChangeVsYesterday != null && (
                                  <span className={indexOverview.indexPercentChangeVsYesterday < 0 ? ' text-red-600 font-semibold' : ' text-green-600 font-semibold'}>
                                    {' '}{indexOverview.indexPercentChangeVsYesterday >= 0 ? '+' : ''}{indexOverview.indexPercentChangeVsYesterday.toFixed(1)} điểm
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* ── Trend chart ── */}
                    <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-gray-100">
                        <h4 className="text-sm font-semibold text-gray-900">Xu hướng lập chỉ mục theo ngày</h4>
                        <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
                          <input type="checkbox" checked={showIndexImpressions} onChange={e => setShowIndexImpressions(e.target.checked)} className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                          Hiển thị lượt hiển thị GSC
                        </label>
                      </div>
                      <div className="p-4">
                        {indexStackChartData.length > 0 ? (
                          <div className="h-[220px] w-full min-w-0">
                            <ResponsiveContainer width="100%" height="100%">
                              <ComposedChart data={indexStackChartData} margin={{ top: 8, right: showIndexImpressions ? 16 : 8, left: 4, bottom: 4 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
                                <YAxis yAxisId="pages" tick={{ fontSize: 11, fill: '#9ca3af' }} tickLine={false} axisLine={false} width={36} />
                                {showIndexImpressions && <YAxis yAxisId="impr" orientation="right" width={44} tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} tickFormatter={(v) => (Number(v) >= 1000 ? `${Math.round(Number(v) / 1000)}k` : String(v))} />}
                                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }} formatter={(value: number, name: string) => [fmtNum(value), name]} labelFormatter={(_label, payload) => (payload?.[0]?.payload?.date != null ? String(payload[0].payload.date) : '')} />
                                <Legend wrapperStyle={{ fontSize: 12 }} />
                                <Bar yAxisId="pages" dataKey="notIndexed" stackId="s" fill="#d1d5db" name="Chưa lập chỉ mục" />
                                <Bar yAxisId="pages" dataKey="indexed" stackId="s" fill="#16a34a" name="Đã lập chỉ mục" radius={[3, 3, 0, 0]} />
                                {showIndexImpressions && <Line yAxisId="impr" type="monotone" dataKey="impressions" name="Lượt hiển thị" stroke="#4f46e5" strokeWidth={2} dot={false} />}
                              </ComposedChart>
                            </ResponsiveContainer>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center py-8 text-gray-400">
                            <svg className="w-8 h-8 mb-2 text-gray-200" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z"/></svg>
                            <p className="text-xs">Chưa có lịch sử snapshot. Biểu đồ xuất hiện khi có dữ liệu theo ngày.</p>
                          </div>
                        )}
                      </div>
                    </div>

                    {indexOverview.sitemapsLive && (
                      <div className="rounded-xl border border-blue-100 bg-blue-50/50 px-4 py-3 flex items-center gap-3">
                        <svg className="w-4 h-4 text-blue-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/></svg>
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-semibold text-blue-800">Sitemaps (Google API): </span>
                          {indexOverview.sitemapsLive.error ? (
                            <span className="text-xs text-red-700">{indexOverview.sitemapsLive.error}</span>
                          ) : (
                            <span className="text-xs text-gray-700">
                              <strong>{indexOverview.sitemapsLive.sitemapCount}</strong> sitemap
                              {indexOverview.sitemapsLive.estimatedUrlsSubmittedInSitemaps != null && <> · <strong>{fmtNum(indexOverview.sitemapsLive.estimatedUrlsSubmittedInSitemaps)}</strong> URL ước tính</>}
                              {indexOverview.sitemapsLive.fetchedAtUtc && <span className="text-gray-400 ml-2">{new Date(indexOverview.sitemapsLive.fetchedAtUtc).toLocaleString()}</span>}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-12 text-gray-400">
                    <svg className="w-8 h-8 mx-auto mb-2 text-gray-200" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                    <p className="text-sm">Chưa có dữ liệu tổng quan. Nhấn <strong>Làm mới</strong> để tải.</p>
                  </div>
                )}

                {/* ── Reasons table (why not indexed) ── */}
                <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-900">
                        {indexValidationFilter === 'error' ? 'Lý do — Lỗi' : indexValidationFilter === 'warn' ? 'Lý do — Cảnh báo' : indexValidationFilter === 'excluded' ? 'Lý do — Bị loại trừ' : 'Lý do chưa lập chỉ mục'}
                      </h4>
                      <p className="text-[11px] text-gray-500 mt-0.5">Nhấn vào hàng để xem danh sách URL bị ảnh hưởng và thực hiện Inspect lại.</p>
                    </div>
                    {indexValidationFilter && indexValidationFilter !== 'indexed' && (
                      <button type="button" onClick={() => setIndexValidationFilter(null)} className="text-xs text-blue-600 hover:underline shrink-0">Xem tất cả lý do</button>
                    )}
                  </div>
                  {indexValidationFilter === 'indexed' ? (
                    <div className="px-5 py-10 text-center">
                      <svg className="w-10 h-10 mx-auto mb-2 text-green-300" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                      <p className="text-sm font-medium text-green-700">{fmtNum(indexCategoryBreakdown.indexedCount)} trang đã được lập chỉ mục</p>
                      <p className="text-xs text-gray-400 mt-1">Cuộn xuống để xem danh sách URL đã lập chỉ mục.</p>
                    </div>
                  ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50/80">
                        <tr>
                          <th className="text-left px-5 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Nguyên nhân</th>
                          <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Nguồn</th>
                          <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Mức độ</th>
                          <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Xu hướng 14 ngày</th>
                          <th className="text-right px-5 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Trang</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {indexReasonsLoading && (!indexNotIndexedReasons || indexNotIndexedReasons.items.length === 0) ? (
                          <tr><td colSpan={5} className="px-5 py-8 text-center text-xs text-gray-400">
                            <svg className="w-4 h-4 animate-spin mx-auto mb-1" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                            Đang tải…
                          </td></tr>
                        ) : filteredReasons.length > 0 ? (
                          filteredReasons.map((row, i) => (
                            <tr
                              key={i}
                              className="hover:bg-blue-50/40 cursor-pointer transition-colors group"
                              onClick={() => { setIndexDrillReason(row.reason); setIndexDrillPage(1); }}
                              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIndexDrillReason(row.reason); setIndexDrillPage(1); } }}
                              role="button"
                              tabIndex={0}
                            >
                              <td className="px-5 py-3.5 text-xs font-medium text-gray-900 max-w-sm" title={row.reason}>
                                <span className="group-hover:text-blue-700 transition-colors">{row.reason}</span>
                              </td>
                              <td className="px-4 py-3.5"><IndexSourceBadge s={row.source} /></td>
                              <td className="px-4 py-3.5"><IndexValidationBadge v={row.validation} /></td>
                              <td className="px-4 py-3.5"><GscIndexReasonSparkline values={row.trend} /></td>
                              <td className="px-5 py-3.5 text-right text-sm font-semibold text-gray-900 tabular-nums">{fmtNum(row.pageCount)}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="px-5 py-10 text-center">
                              <svg className="w-8 h-8 mx-auto mb-2 text-gray-200" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                              <p className="text-xs text-gray-500">
                                {indexOverview && indexOverview.notIndexedCount === 0
                                  ? 'Tất cả URL đã được lập chỉ mục — không có trang cần xem xét.'
                                  : 'Chưa có nhóm lý do. Hãy Inspect thêm URL để thu thập dữ liệu.'}
                              </p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  )}
                </div>

                {/* ── URL Inspection tool ── */}
                <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
                    <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
                    <div>
                      <h4 className="text-sm font-semibold text-gray-900">URL Inspection</h4>
                      <p className="text-[11px] text-gray-500 mt-0.5">Gọi Google URL Inspection API để kiểm tra trạng thái lập chỉ mục của một URL cụ thể.</p>
                    </div>
                  </div>
                  <div className="p-5">
                    <form onSubmit={runInspect} className="flex flex-wrap gap-2">
                      <input type="url" required value={inspectUrl} onChange={e => setInspectUrl(e.target.value)} placeholder="https://example.com/trang-can-kiem-tra" className="flex-1 min-w-[240px] px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
                      <button type="submit" disabled={inspectLoading || !selectedSite} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
                        {inspectLoading ? 'Đang kiểm tra…' : 'Inspect URL'}
                      </button>
                    </form>

                    {inspectResult && (
                      <div className="mt-4 rounded-xl border border-gray-100 bg-gray-50 overflow-hidden">
                        <div className={`px-4 py-3 border-b border-gray-100 flex flex-wrap items-center gap-2 ${inspectResult.isIndexed ? 'bg-green-50' : 'bg-red-50'}`}>
                          <IndexStatusBadge indexed={inspectResult.isIndexed} label={inspectResult.statusLabel ?? undefined} />
                          <span className="text-xs text-gray-600 break-all">{inspectResult.inspectionUrl}</span>
                        </div>
                        {inspectResult.reasonLabel && (
                          <div className="px-4 py-2.5 border-b border-gray-100 text-xs"><span className="text-gray-500">Lý do: </span><span className="font-medium text-gray-900">{inspectResult.reasonLabel}</span></div>
                        )}
                        {inspectResult.previousIsIndexed != null && (
                          <div className="px-4 py-2 border-b border-gray-100 text-xs text-gray-600">
                            Lần kiểm tra trước: {inspectResult.previousIsIndexed ? <span className="text-green-700 font-medium">Đã lập chỉ mục</span> : <span className="text-red-700 font-medium">Chưa lập chỉ mục</span>}
                            {inspectResult.previousInspectedAtUtc && <span className="text-gray-400 ml-1">({new Date(inspectResult.previousInspectedAtUtc).toLocaleString()})</span>}
                          </div>
                        )}
                        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-gray-100">
                          {[
                            ['Coverage', inspectResult.coverageState],
                            ['Indexing state', inspectResult.indexingState],
                            ['Page fetch', inspectResult.pageFetchState],
                            ['Robots.txt', inspectResult.robotsTxtState],
                            ['Last crawl', inspectResult.lastCrawlTime],
                            ['Canonical (Google)', inspectResult.canonicalUrl],
                          ].map(([label, value]) => (
                            <div key={label} className="bg-white px-4 py-2.5">
                              <dt className="text-[10px] font-medium text-gray-500 uppercase tracking-wide mb-0.5">{label}</dt>
                              <dd className="text-xs text-gray-900 break-all">{formatGscInspectDetail(value ?? '') || '—'}</dd>
                            </div>
                          ))}
                        </dl>
                        {inspectResult.issues.length > 0 && (
                          <div className="px-4 py-3 bg-orange-50 border-t border-orange-100">
                            <p className="text-[11px] font-semibold text-orange-900 mb-1">Vấn đề Mobile Usability</p>
                            <ul className="list-disc list-inside text-xs text-orange-800 space-y-0.5">
                              {inspectResult.issues.map((issue, i) => <li key={i}>{issue}</li>)}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Bulk inspection (collapsible) ── */}
                <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setBulkOpen(o => !o)}
                    className="w-full px-5 py-4 flex items-center gap-3 text-left hover:bg-gray-50 transition-colors"
                  >
                    <svg className="w-4 h-4 text-gray-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-semibold text-gray-900">Bulk URL Inspection</h4>
                      <p className="text-[11px] text-gray-500">Dán nhiều URL (mỗi dòng một URL) hoặc tải lên file .txt/.csv.</p>
                    </div>
                    <svg className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${bulkOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
                  </button>
                  {bulkOpen && <div className="border-t border-gray-100" />}
                  {bulkOpen && <div className="p-5 space-y-3">
                    <form onSubmit={runBulkFromText} className="space-y-3">
                      <textarea value={bulkText} onChange={e => setBulkText(e.target.value)} placeholder={'https://example.com/trang-a\nhttps://example.com/trang-b'} rows={4} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm font-mono resize-y focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
                      <div className="flex flex-wrap gap-2 items-center">
                        <button type="submit" disabled={bulkRunning || !selectedSite || !bulkText.trim()} className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white rounded-lg text-sm font-medium hover:bg-gray-800 disabled:opacity-50 transition-colors">
                          <svg className={`w-3.5 h-3.5 ${bulkRunning ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24">{bulkRunning ? <><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></> : <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>}</svg>
                          {bulkRunning ? 'Đang chạy…' : 'Chạy Inspect'}
                        </button>
                        <label className="inline-flex items-center gap-1.5 text-sm text-blue-600 cursor-pointer hover:text-blue-800">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
                          Tải file lên
                          <input type="file" accept=".txt,.csv,text/plain" className="hidden" disabled={bulkRunning || !selectedSite} onChange={onBulkFile} />
                        </label>
                      </div>
                    </form>
                    {bulkSummary && (
                      <div className="rounded-xl border border-gray-100 bg-white overflow-hidden">
                        <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                          <p className="text-xs font-semibold text-gray-700">Kết quả</p>
                          <div className="flex gap-3 text-xs">
                            <span className="text-green-700 font-medium">✓ {bulkSummary.succeeded} thành công</span>
                            {bulkSummary.failed > 0 && <span className="text-red-700 font-medium">✗ {bulkSummary.failed} lỗi</span>}
                          </div>
                        </div>
                        <ul className="max-h-48 overflow-y-auto divide-y divide-gray-50">
                          {bulkSummary.results.map((r, i) => (
                            <li key={i} className={`px-4 py-2 text-xs flex items-start gap-2 ${r.ok ? 'text-green-800' : 'text-red-700'}`}>
                              <span className="shrink-0 mt-0.5">{r.ok ? '✓' : '✗'}</span>
                              <span className="break-all">{r.url}{!r.ok && r.error && <span className="text-gray-500"> — {r.error}</span>}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>}
                </div>

                {/* ── URL list ── */}
                <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden" ref={indexingUrlListRef}>
                  <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-900">Danh sách URL đã kiểm tra</h4>
                      <p className="text-[11px] text-gray-500 mt-0.5">Tất cả URL đã được Inspect, kèm trạng thái và lịch sử thay đổi.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {/* status filter chips */}
                      <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs">
                        {([['all', 'Tất cả'], ['indexed', 'Đã lập chỉ mục'], ['notIndexed', 'Chưa lập chỉ mục']] as const).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => { setStatusFilter(val); setIndexPage(1); }}
                            className={`px-3 py-1.5 font-medium transition-colors ${statusFilter === val ? (val === 'notIndexed' ? 'bg-red-500 text-white' : val === 'indexed' ? 'bg-green-600 text-white' : 'bg-gray-700 text-white') : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <input type="search" value={urlQueryInput} onChange={e => setUrlQueryInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { setUrlQuery(urlQueryInput.trim()); setIndexPage(1); } }} placeholder="Lọc theo URL…" className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs w-44 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
                      <button type="button" onClick={() => { setUrlQuery(urlQueryInput.trim()); setIndexPage(1); }} className="px-3 py-1.5 bg-gray-100 text-gray-700 rounded-lg text-xs font-medium hover:bg-gray-200 transition-colors">Lọc</button>
                    </div>
                  </div>
                  {indexUrlsLoading && !indexUrls ? (
                    <div className="flex items-center gap-2 text-xs text-gray-400 px-5 py-8"><svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>Đang tải…</div>
                  ) : indexUrls && indexUrls.items.length === 0 ? (
                    <div className="text-center py-12 text-gray-400">
                      <svg className="w-8 h-8 mx-auto mb-2 text-gray-200" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
                      <p className="text-xs">{statusFilter === 'indexed' ? 'Chưa có URL nào đã lập chỉ mục.' : statusFilter === 'notIndexed' ? 'Không có URL nào chưa lập chỉ mục — tất cả đã được index!' : 'Chưa có URL nào. Dùng URL Inspection phía trên để bắt đầu thu thập dữ liệu.'}</p>
                    </div>
                  ) : indexUrls ? (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50/80">
                            <tr>
                              <th className="text-left px-5 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">URL</th>
                              <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Trạng thái</th>
                              <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Lý do</th>
                              <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Lần kiểm tra cuối</th>
                              <th className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">So với lần trước</th>
                              <th className="text-right px-5 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Theo dõi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {indexUrls.items.map(row => (
                              <tr key={row.id} className="hover:bg-blue-50/30 transition-colors">
                                <td className="px-5 py-3 text-xs text-blue-700 max-w-xs truncate" title={row.url}>
                                  <a href={row.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{row.url}</a>
                                </td>
                                <td className="px-4 py-3"><IndexStatusBadge indexed={row.status === 'Indexed'} label={row.status} /></td>
                                <td className="px-4 py-3 text-xs text-gray-600 max-w-[180px] truncate" title={row.reason}>{row.reason || '—'}</td>
                                <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{new Date(row.lastCheckedUtc).toLocaleString('vi-VN')}</td>
                                <td className="px-4 py-3 text-xs">
                                  {row.previousIsIndexed == null ? <span className="text-gray-400">—</span> : (
                                    <div>
                                      {row.previousIsIndexed ? <span className="text-green-700">Đã lập chỉ mục</span> : <span className="text-red-600">Chưa lập chỉ mục</span>}
                                      {row.previousCheckedUtc && <p className="text-[10px] text-gray-400 mt-0.5">{new Date(row.previousCheckedUtc).toLocaleString('vi-VN')}</p>}
                                    </div>
                                  )}
                                </td>
                                <td className="px-5 py-3 text-right">
                                  <button type="button" onClick={() => toggleMonitored(row)} className={`text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors ${row.isMonitored ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
v                                    {row.isMonitored ? '★ Theo dõi' : 'Theo dõi'}
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100">
                        <span className="text-xs text-gray-500">Trang {indexUrls.page} · <strong>{fmtNum(indexUrls.total)}</strong> URL</span>
                        <div className="flex gap-1.5">
                          <button type="button" disabled={indexPage <= 1} onClick={() => setIndexPage(p => Math.max(1, p - 1))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7"/></svg>
                            Trước
                          </button>
                          <button type="button" disabled={indexPage * indexUrls.pageSize >= indexUrls.total} onClick={() => setIndexPage(p => p + 1)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-40">
                            Sau
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7"/></svg>
                          </button>
                        </div>
                      </div>
                    </>
                  ) : null}
                </div>

                {/* ── Sitemaps ── */}
                <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-900">Sitemaps</h4>
                      <p className="text-[11px] text-gray-500 mt-0.5">Quản lý sitemap đã nộp cho property này qua Google Search Console.</p>
                    </div>
                    <button type="button" onClick={loadSitemaps} disabled={sitemapsLoading} className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 hover:text-gray-900 px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-50">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                      {sitemapsLoading ? 'Đang làm mới…' : 'Làm mới'}
                    </button>
                  </div>
                  <div className="p-5">
                    <form onSubmit={submitSitemap} className="flex flex-wrap gap-2 mb-5">
                      <input type="url" value={newSitemapUrl} onChange={e => setNewSitemapUrl(e.target.value)} placeholder="https://example.com/sitemap.xml" className="flex-1 min-w-[220px] px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" />
                      <button type="submit" disabled={sitemapSubmitting || !newSitemapUrl.trim()} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/></svg>
                        {sitemapSubmitting ? 'Đang nộp…' : 'Nộp Sitemap'}
                      </button>
                    </form>
                    {sitemapsLoading && sitemaps.length === 0 ? (
                      <div className="flex items-center gap-2 text-xs text-gray-400 py-6">
                        <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                        Đang tải…
                      </div>
                    ) : sitemaps.length === 0 ? (
                      <div className="text-center py-8 text-gray-400">
                        <svg className="w-8 h-8 mx-auto mb-2 text-gray-200" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/></svg>
                        <p className="text-xs">Chưa có sitemap nào cho property này.</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-gray-100">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50/80">
                            <tr>
                              {['Sitemap URL', 'Loại', 'Số trang', 'Nộp lúc', 'Vấn đề', 'Thao tác'].map(h => (
                                <th key={h} className="text-left px-4 py-3 text-[11px] font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {sitemaps.map((sm) => (
                              <tr key={sm.path} className="hover:bg-blue-50/30 transition-colors">
                                <td className="px-4 py-2.5 text-xs max-w-xs truncate" title={sm.path}>
                                  <a href={sm.path} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{sm.path}</a>
                                </td>
                                <td className="px-4 py-2.5 text-xs text-gray-600">{sm.type}{sm.isSitemapsIndex ? ' (index)' : ''}</td>
                                <td className="px-4 py-2.5 text-xs text-gray-900">{sm.pageCount != null ? fmtNum(sm.pageCount) : '—'}</td>
                                <td className="px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">{sm.lastSubmitted ?? '—'}</td>
                                <td className="px-4 py-2.5 text-xs"><SitemapIssuesDisplay sm={sm} /></td>
                                <td className="px-4 py-2.5">
                                  <button type="button" onClick={() => removeSitemap(sm.path)} className="text-xs font-medium text-red-600 hover:text-red-800 hover:underline">Xóa</button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </>
              )}
            </div>
          )}

            {tab === 'ai' && (
              <div className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-gray-800">AI Insights</h3>
                    <p className="text-xs text-gray-400 mt-0.5">Phân tích tự động dựa trên dữ liệu GSC hiện tại</p>
                  </div>
                  <button
                    onClick={async () => {
                      if (!summary) return;
                      setAiLoading(true);
                      try {
                        const ctx = `Google Search Console summary:\n- Total Clicks: ${summary.totalClicks.toLocaleString()} (${summary.clicksChangePct?.toFixed(1) ?? 0}% vs prev)\n- Total Impressions: ${summary.totalImpressions.toLocaleString()}\n- Avg CTR: ${(summary.avgCtr * 100).toFixed(2)}%\n- Avg Position: ${summary.avgPosition?.toFixed(1)}\nTop queries: ${summary.topQueries.slice(0, 5).map(q => `"${q.query}" (${q.clicks} clicks, pos ${q.position.toFixed(1)})`).join(', ')}\nTop pages: ${summary.topPages.slice(0, 5).map(p => `${p.page} (${p.clicks} clicks)`).join(', ')}`;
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
                    <p className="text-sm">Nhấn <strong>Phân tích AI</strong> để nhận nhận xét từ GPT về hiệu suất GSC.</p>
                  </div>
                )}
              </div>
            )}

          </div>
        </div>
      )}

      {!summary && !loading && selectedSite && (
        <div className="text-center py-12 text-gray-400">
          <p>No data yet. Click <strong>Sync Data</strong> to fetch from Google Search Console.</p>
        </div>
      )}

      {searchTypeModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40" role="dialog" aria-modal="true" aria-labelledby="gsc-search-type-title">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-5 pt-4 pb-2 border-b border-gray-100">
              <h2 id="gsc-search-type-title" className="text-lg font-semibold text-gray-900">Loại tìm kiếm</h2>
              <div className="flex gap-6 mt-3">
                <button
                  type="button"
                  onClick={() => setSearchTypeModalTab('filter')}
                  className={`pb-2 text-sm font-medium border-b-2 -mb-px transition-colors ${searchTypeModalTab === 'filter' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                >
                  Bộ lọc
                </button>
                <button
                  type="button"
                  onClick={() => setSearchTypeModalTab('compare')}
                  className={`pb-2 text-sm font-medium border-b-2 -mb-px transition-colors ${searchTypeModalTab === 'compare' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                >
                  Compare
                </button>
              </div>
            </div>

            <div className="px-5 py-4 overflow-y-auto flex-1">
              {searchTypeModalTab === 'filter' ? (
                <fieldset className="space-y-3">
                  <legend className="sr-only">Chọn một loại tìm kiếm</legend>
                  {(Object.keys(GSC_SEARCH_TYPE_LABELS) as GscSearchTypeKey[]).map(k => (
                    <label key={k} className="flex items-center gap-3 cursor-pointer text-sm text-gray-800">
                      <input
                        type="radio"
                        name="gsc-filter-type"
                        checked={draftFilterType === k}
                        onChange={() => setDraftFilterType(k)}
                        className="text-blue-600"
                      />
                      {GSC_SEARCH_TYPE_LABELS[k]}
                    </label>
                  ))}
                </fieldset>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Loại thứ nhất</label>
                    <select
                      value={draftCompareA}
                      onChange={e => setDraftCompareA(e.target.value as GscSearchTypeKey)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                    >
                      {(Object.keys(GSC_SEARCH_TYPE_LABELS) as GscSearchTypeKey[]).map(k => (
                        <option key={k} value={k}>{GSC_SEARCH_TYPE_LABELS[k]}</option>
                      ))}
                    </select>
                  </div>
                  <p className="text-center text-sm text-gray-500">so với</p>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Loại thứ hai</label>
                    <select
                      value={draftCompareB}
                      onChange={e => setDraftCompareB(e.target.value as GscSearchTypeKey)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
                    >
                      {(Object.keys(GSC_SEARCH_TYPE_LABELS) as GscSearchTypeKey[]).map(k => (
                        <option key={k} value={k}>{GSC_SEARCH_TYPE_LABELS[k]}</option>
                      ))}
                    </select>
                  </div>
                  <p className="text-xs text-gray-400">Sau khi áp dụng, biểu đồ tổng quan chuyển sang đường để so sánh lượt nhấp giữa hai loại.</p>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-gray-100 flex justify-end gap-2 bg-gray-50/80">
              <button
                type="button"
                onClick={() => setSearchTypeModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Huỷ
              </button>
              <button
                type="button"
                onClick={applySearchTypeModal}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                Áp dụng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
