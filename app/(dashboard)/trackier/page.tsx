"use client";

import React, { useEffect, useState } from "react";
import { exportToExcel, exportToExcelMultiSheet } from "@/lib/export";

type Tab = "campaigns" | "publishers" | "stats";
interface StatRow { id: string; name: string; clicks: number; conversions: number; revenue: number; payout: number; }
interface DetailState { open: boolean; loading: boolean; rows: StatRow[]; raw?: unknown; error?: string; }

// ── helpers ───────────────────────────────────────────────────────────────

function pickArray(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (!data || typeof data !== "object") return [];
  for (const val of Object.values(data as object)) {
    if (Array.isArray(val)) return val as Record<string, unknown>[];
    if (val && typeof val === "object") { const n = pickArray(val); if (n.length) return n; }
  }
  return [];
}

/** Flatten one level of nesting so every value is a string */
function flattenRow(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined || Array.isArray(v)) continue;
    if (typeof v === "object") {
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        if (v2 !== null && v2 !== undefined && typeof v2 !== "object" && !Array.isArray(v2))
          out[`${k}.${k2}`] = String(v2);
      }
    } else {
      out[k] = String(v);
    }
  }
  return out;
}

/** Derive column order from first N rows, with priority columns first */
function getColumns(rows: Record<string, string>[], priority: string[] = []): string[] {
  const seen = new Set<string>(); const cols: string[] = [];
  for (const r of rows.slice(0, 20))
    for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); cols.push(k); }
  if (!priority.length) return cols;
  const rest = cols.filter((c) => !priority.includes(c));
  return [...priority.filter((c) => seen.has(c)), ...rest];
}

const FRIENDLY: Record<string, string> = {
  id:"ID", _id:"ID",
  company:"Company", company_name:"Company Name", companyName:"Company Name",
  affiliate_company:"Company", affiliateCompany:"Company",
  name:"Name", full_name:"Full Name", fullName:"Full Name", username:"Username",
  email:"Email", email_id:"Email", emailId:"Email",
  phone:"Phone", phone_number:"Phone", phoneNumber:"Phone", mobile:"Mobile",
  title:"Title", campaign:"Campaign", campaign_name:"Campaign Name", campaignName:"Campaign Name",
  status:"Status",
  country:"Country", currency:"Currency",
  website:"Website", url:"URL",
  manager:"Manager", account_manager:"Account Manager", accountManager:"Account Manager",
  category:"Category", vertical:"Vertical", niche:"Niche",
  payout:"Payout", commission:"Commission", rate:"Rate",
  type:"Type",
  tracking_url:"Tracking URL", trackingUrl:"Tracking URL",
  preview_url:"Preview URL", previewUrl:"Preview URL",
  smart_link:"Smart Link", smartLink:"Smart Link",
  landing_url:"Landing URL", landingUrl:"Landing URL",
  created_at:"Created", createdAt:"Created", updated_at:"Updated", updatedAt:"Updated",
  description:"Description",
};

function friendlyLabel(col: string): string {
  if (FRIENDLY[col]) return FRIENDLY[col];
  return col.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/_/g," ").replace(/\b\w/g,(c)=>c.toUpperCase());
}

function isUrlCol(col: string, val: string): boolean {
  const c = col.toLowerCase();
  return (c.includes("url") || c.includes("link")) && val.startsWith("http");
}

function CopyCell({ val }: { val: string }) {
  const [copied, setCopied] = React.useState(false);
  function copy(e: React.MouseEvent) {
    e.stopPropagation();
    navigator.clipboard.writeText(val).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  }
  return (
    <span className="flex items-center gap-1 min-w-0">
      <span className="truncate max-w-[160px] text-blue-600 text-xs" title={val}>{val}</span>
      <button onClick={copy} title="Copy URL"
        className={`flex-shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${copied?"bg-green-100 text-green-600 border-green-200":"bg-gray-100 text-gray-500 border-gray-200 hover:bg-blue-100 hover:text-blue-600 hover:border-blue-200"}`}>
        {copied ? "✓" : "Copy"}
      </button>
    </span>
  );
}

// Publisher: id first, then company variants, name, email, phone, status
const PUB_PRIORITY  = ["id","_id","company","company_name","companyName","affiliate_company","affiliateCompany","name","full_name","username","email","email_id","emailId","phone","phone_number","mobile","status","country","website"];
// Campaign: id first, then title/name, email, phone, status, then url fields
const CAMP_PRIORITY = ["id","_id","title","name","campaign","campaign_name","email","email_id","phone","phone_number","status","country","category","payout","tracking_url","trackingUrl","preview_url","smart_link"];

function num(v: unknown) { const n = Number(v); return isNaN(n) ? 0 : n; }
function fmt(n: number) { return n>=1_000_000?(n/1_000_000).toFixed(2)+"M":n>=1_000?(n/1_000).toFixed(1)+"K":n.toLocaleString(); }
function fmtMoney(n: number) { return n===0?"₹0":"₹"+n.toLocaleString("en-IN",{maximumFractionDigits:0}); }
function todayStr() { return new Date().toISOString().slice(0,10); }
function monthStartStr() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`; }

function StatusBadge({ s }: { s?: string }) {
  if (!s) return <span className="text-gray-300 text-xs">—</span>;
  const c = s.toLowerCase()==="active"?"bg-green-100 text-green-700":["inactive","paused"].includes(s.toLowerCase())?"bg-yellow-100 text-yellow-700":"bg-gray-100 text-gray-600";
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${c}`}>{s}</span>;
}

function extractStatRows(data: unknown, nameKeys: string[], idKeys: string[]): StatRow[] {
  return pickArray(data).map((r) => {
    let name="", id="";
    for (const key of nameKeys.flatMap((k)=>[k,k+"s"])) {
      const nested = r[key];
      if (nested && typeof nested==="object" && !Array.isArray(nested)) {
        const n = nested as Record<string,unknown>;
        name = String(n.title??n.name??n.company??n.company_name??n.companyName??n.username??n.email??n.first_name??"");
        id   = String(n.id??n._id??"");
        if (name) break;
      }
    }
    if (!name) name = String(r.publisher??r.campaign??r.offer??
      r.campaign_title??r.campaignTitle??r.campaign_name??r.campaignName??
      r.offer_title??r.offerTitle??r.offer_name??r.offerName??
      r.publisher_name??r.publisherName??r.publisher_company??r.publisherCompany??
      r.affiliate_name??r.affiliateName??r.affiliate_company??r.affiliateCompany??
      r.pub_name??r.pubName??r.aff_name??r.affName??
      r.company_name??r.companyName??r.company??r.name??r.title??r.label??r.username??r.email??"");
    if (!id) {
      for (const k of idKeys) {
        const v = r[k];
        if (v !== undefined && v !== null && String(v) !== "" && String(v) !== "0") { id = String(v); break; }
      }
    }
    return {
      id, name,
      clicks:      num(r.clicks??r.click??r.total_clicks??r.click_count??r.clickCount),
      conversions: num(r.conversions??r.conversion??r.total_conversions??r.sale_count??r.saleCount??r.sales),
      revenue:     num(r.revenue??r.sale_amount??r.saleAmount??r.total_revenue??r.gross_revenue??r.gross),
      payout:      num(r.payout??r.commission??r.total_payout??r.affiliate_payout??r.affiliatePayout??r.net),
    };
  });
}

const PUB_ID_KEYS  = ["publisher_id","publisherId","affiliate_id","affiliateId","pub_id","pubId","aff_id","affId","id","_id"];
const CAMP_ID_KEYS = ["campaign_id","campaignId","offer_id","offerId","id","_id"];

const DLIcon = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
  </svg>
);

function exportStatRows(rows: StatRow[], nameKey: string, filename: string) {
  exportToExcel(rows.map((r)=>({
    [nameKey]: r.name||r.id, Clicks:r.clicks, Conversions:r.conversions,
    "CVR %": r.clicks>0?+((r.conversions/r.clicks)*100).toFixed(1):0,
    Revenue:r.revenue, Payout:r.payout,
  })), filename, nameKey);
}

// ── StatsTable ─────────────────────────────────────────────────────────────
// IMPORTANT: uses React.Fragment (not <>) so keys are properly tracked

function StatsTable({ rows, label, onRowClick, detail, subLabel, onSubExport }: {
  rows: StatRow[]; label: string; onRowClick: (id: string) => void;
  detail: Record<string, DetailState>; subLabel: string;
  onSubExport?: (parentName: string, subRows: StatRow[]) => void;
}) {
  const sorted = [...rows].sort((a, b) => b.clicks - a.clicks);
  const tC = rows.reduce((s,r)=>s+r.clicks,0);
  const tCv = rows.reduce((s,r)=>s+r.conversions,0);
  const tR = rows.reduce((s,r)=>s+r.revenue,0);
  const tP = rows.reduce((s,r)=>s+r.payout,0);
  const gCvr = tC>0?((tCv/tC)*100).toFixed(1):"0.0";

  if (!sorted.length) return <div className="card text-center py-8 text-sm text-gray-400">No {label.toLowerCase()} data for this period</div>;

  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-200">
            <th className="text-left px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200">{label}</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200 w-20">Clicks</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200 w-24">Conversions</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200 w-16">CVR</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium border-r border-gray-200 w-28">Revenue</th>
            <th className="text-right px-4 py-2.5 text-gray-500 font-medium w-28">Payout</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => {
            const cvr = r.clicks>0?((r.conversions/r.clicks)*100).toFixed(1):"0.0";
            const det = detail[r.id];
            const isOpen = !!det?.open;
            return (
              // React.Fragment with key — critical for expand/collapse to work correctly
              <React.Fragment key={r.id || `row-${i}`}>
                <tr
                  className={`border-b border-gray-100 cursor-pointer transition-colors ${isOpen?"bg-blue-50":i%2===0?"bg-white":"bg-gray-50/40"} hover:bg-blue-50/40`}
                  onClick={() => onRowClick(r.id)}
                >
                  <td className="px-4 py-2.5 border-r border-gray-100">
                    <span className="font-medium text-blue-700 flex items-center gap-1.5">
                      <span className={`inline-flex items-center justify-center w-4 h-4 rounded border text-xs font-bold flex-shrink-0 ${isOpen?"border-blue-400 bg-blue-100 text-blue-600":"border-gray-300 bg-white text-gray-500"}`}>
                        {isOpen?"−":"+"}
                      </span>
                      {r.name||<span className="text-gray-400 italic">Unnamed</span>}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right text-gray-700 border-r border-gray-100">{fmt(r.clicks)}</td>
                  <td className="px-4 py-2.5 text-right text-gray-700 border-r border-gray-100">{fmt(r.conversions)}</td>
                  <td className="px-4 py-2.5 text-right text-gray-500 border-r border-gray-100">{cvr}%</td>
                  <td className="px-4 py-2.5 text-right text-green-700 font-medium border-r border-gray-100">{fmtMoney(r.revenue)}</td>
                  <td className="px-4 py-2.5 text-right text-orange-600">{fmtMoney(r.payout)}</td>
                </tr>
                {isOpen && (
                  <tr className="border-b border-blue-100 bg-blue-50/30">
                    <td colSpan={6} className="px-0 py-0">
                      {det.loading ? (
                        <div className="px-8 py-3 text-xs text-gray-400">Loading {subLabel} breakdown for <strong>{r.name}</strong>…</div>
                      ) : det.error ? (
                        <div className="px-8 py-3 text-xs text-red-500">{det.error}</div>
                      ) : det.rows.length===0 && det.raw ? (
                        <div className="px-8 py-3">
                          <p className="text-xs text-amber-600 mb-1">No {subLabel} rows extracted. Raw:</p>
                          <pre className="text-xs bg-white border rounded p-2 max-h-32 overflow-auto">{JSON.stringify(det.raw,null,2)}</pre>
                        </div>
                      ) : det.rows.length===0 ? (
                        <div className="px-8 py-3 text-xs text-gray-400">No {subLabel} data found for {r.name}</div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between px-6 py-2 border-b border-blue-100 bg-blue-50/60">
                            <span className="text-xs text-blue-700 font-medium">
                              All {subLabel}s — overall period stats
                              <span className="ml-2 text-blue-400 font-normal text-[11px]">(Trackier does not expose per-{label.toLowerCase()} {subLabel.toLowerCase()} breakdown via API)</span>
                            </span>
                            {onSubExport && (
                              <button onClick={(e)=>{e.stopPropagation();onSubExport(r.name,det.rows);}}
                                className="flex items-center gap-1 text-xs text-gray-500 hover:text-blue-600 px-2 py-1 rounded hover:bg-blue-100">
                                <DLIcon/> Export
                              </button>
                            )}
                          </div>
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-blue-100">
                                <th className="text-left pl-10 pr-4 py-2 text-gray-400 font-medium border-r border-blue-100">{subLabel}</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium border-r border-blue-100 w-20">Clicks</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium border-r border-blue-100 w-24">Conversions</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium border-r border-blue-100 w-16">CVR</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium border-r border-blue-100 w-28">Revenue</th>
                                <th className="text-right px-4 py-2 text-gray-400 font-medium w-28">Payout</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...det.rows].sort((a,b)=>b.clicks-a.clicks).map((sub,si)=>{
                                const scvr=sub.clicks>0?((sub.conversions/sub.clicks)*100).toFixed(1):"0.0";
                                return (
                                  <tr key={sub.id||si} className={`border-b border-blue-50 ${si%2===0?"bg-blue-50/20":"bg-white/60"}`}>
                                    <td className="pl-10 pr-4 py-2 font-medium text-gray-700 border-r border-blue-50">{sub.name||"—"}</td>
                                    <td className="px-4 py-2 text-right text-gray-600 border-r border-blue-50">{fmt(sub.clicks)}</td>
                                    <td className="px-4 py-2 text-right text-gray-600 border-r border-blue-50">{fmt(sub.conversions)}</td>
                                    <td className="px-4 py-2 text-right text-gray-400 border-r border-blue-50">{scvr}%</td>
                                    <td className="px-4 py-2 text-right text-green-700 font-medium border-r border-blue-50">{fmtMoney(sub.revenue)}</td>
                                    <td className="px-4 py-2 text-right text-orange-600">{fmtMoney(sub.payout)}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </>
                      )}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold">
            <td className="px-4 py-2.5 text-gray-700 border-r border-gray-200">Total</td>
            <td className="px-4 py-2.5 text-right text-gray-700 border-r border-gray-200">{fmt(tC)}</td>
            <td className="px-4 py-2.5 text-right text-gray-700 border-r border-gray-200">{fmt(tCv)}</td>
            <td className="px-4 py-2.5 text-right text-gray-500 border-r border-gray-200">{gCvr}%</td>
            <td className="px-4 py-2.5 text-right text-green-700 border-r border-gray-200">{fmtMoney(tR)}</td>
            <td className="px-4 py-2.5 text-right text-orange-600">{fmtMoney(tP)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function TrackierPage() {
  const [tab, setTab] = useState<Tab>("campaigns");

  // Trackier raw list data (all fields flattened)
  const [tkCampRows,  setTkCampRows]  = useState<Record<string,string>[]>([]);
  const [tkPubRows,   setTkPubRows]   = useState<Record<string,string>[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError,   setListError]   = useState<string|null>(null);
  const [fetchedList, setFetchedList] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  // Stats
  const [statsPreset,   setStatsPreset]   = useState("thisMonth");
  const [statsStart,    setStatsStart]    = useState(monthStartStr());
  const [statsEnd,      setStatsEnd]      = useState(todayStr());
  const [pubStats,      setPubStats]      = useState<StatRow[]>([]);
  const [campStats,     setCampStats]     = useState<StatRow[]>([]);
  const [statsLoading,  setStatsLoading]  = useState(false);
  const [statsError,    setStatsError]    = useState<string|null>(null);
  const [statsFetched,  setStatsFetched]  = useState(false);


  // Tree-view detail
  const [campDetail, setCampDetail] = useState<Record<string,DetailState>>({});
  const [pubDetail,  setPubDetail]  = useState<Record<string,DetailState>>({});

  // Specific report drill-down
  const [drillMode,    setDrillMode]    = useState<"campaign"|"publisher">("campaign");
  const [drillId,      setDrillId]      = useState("");
  const [drillRows,    setDrillRows]    = useState<StatRow[]>([]);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillError,   setDrillError]   = useState<string|null>(null);

  // ── Data loading ────────────────────────────────────────────────────────

  async function fetchList(t: "campaigns"|"publishers", force=false) {
    if (fetchedList.has(t) && !force) return;
    setListLoading(true); setListError(null);
    try {
      const res = await fetch(`/api/trackier?type=${t}`);
      const data = await res.json();
      if (!res.ok) { setListError(data.error||`Failed to fetch ${t}`); return; }
      const rows = pickArray(data).map(flattenRow);
      if (t==="campaigns") setTkCampRows(rows);
      else setTkPubRows(rows);
      setFetchedList((p) => new Set(Array.from(p).concat(t)));
    } catch (e) { setListError(`Error: ${e instanceof Error?e.message:"?"}`); }
    setListLoading(false);
  }

  // ── Data loading ──────────────────────────────────────────────────────────

  async function fetchStats(force=false) {
    if (statsFetched && !force) return;
    setStatsLoading(true); setStatsError(null);
    setCampDetail({}); setPubDetail({});
    try {
      const qs = `&start=${statsStart}&end=${statsEnd}`;
      const [pr, cr] = await Promise.all([
        fetch(`/api/trackier?type=report_publisher${qs}`),
        fetch(`/api/trackier?type=report_campaign${qs}`),
      ]);
      const [pd, cd] = await Promise.all([pr.json(), cr.json()]);
      if (!pr.ok) { setStatsError(pd.error||"Failed publisher stats"); return; }
      if (!cr.ok) { setStatsError(cd.error||"Failed campaign stats"); return; }
      setPubStats(extractStatRows(pd, ["publisher","affiliate","pub"], PUB_ID_KEYS));
      setCampStats(extractStatRows(cd, ["campaign","offer","camp"], CAMP_ID_KEYS));
      setStatsFetched(true);
    } catch (e) { setStatsError(`Error: ${e instanceof Error?e.message:"?"}`); }
    setStatsLoading(false);
  }

  function toggleCampDetail(campId: string) {
    const cur = campDetail[campId];
    if (cur && (cur.rows.length > 0 || cur.raw !== undefined)) {
      setCampDetail((p) => ({...p, [campId]: {...p[campId], open: !p[campId].open}})); return;
    }
    // Trackier API does not support filtered publisher breakdown per campaign.
    // Show all publishers with their overall period stats so the user has context.
    setCampDetail((p) => ({...p, [campId]: {open: true, loading: false, rows: pubStats}}));
  }

  function togglePubDetail(pubId: string) {
    const cur = pubDetail[pubId];
    if (cur && (cur.rows.length > 0 || cur.raw !== undefined)) {
      setPubDetail((p) => ({...p, [pubId]: {...p[pubId], open: !p[pubId].open}})); return;
    }
    // Show all campaigns with their overall period stats.
    setPubDetail((p) => ({...p, [pubId]: {open: true, loading: false, rows: campStats}}));
  }

  async function loadDrillDown() {
    if (!drillId) return;
    setDrillLoading(true); setDrillError(null); setDrillRows([]);
    try {
      const qs = drillMode==="campaign"
        ? `type=report_publisher&campaign_id=${encodeURIComponent(drillId)}&start=${statsStart}&end=${statsEnd}`
        : `type=report_campaign&publisher_id=${encodeURIComponent(drillId)}&start=${statsStart}&end=${statsEnd}`;
      const res = await fetch(`/api/trackier?${qs}`);
      const data = await res.json();
      if (!res.ok) { setDrillError(data.error||"Failed"); return; }
      setDrillRows(extractStatRows(data, drillMode==="campaign"?["publisher","affiliate","pub"]:["campaign","offer","camp"], drillMode==="campaign"?PUB_ID_KEYS:CAMP_ID_KEYS));
    } catch (e) { setDrillError(`Error: ${e instanceof Error?e.message:"?"}`); }
    setDrillLoading(false);
  }

  // ── Exports ─────────────────────────────────────────────────────────────

  function exportTab(rows: Record<string,string>[], name: string) {
    exportToExcel(rows as Record<string,unknown>[], name, "id");
  }

  function exportStats() {
    const cvr = (r: StatRow) => r.clicks>0?+((r.conversions/r.clicks)*100).toFixed(1):0;
    exportToExcelMultiSheet([
      { name:"By Campaign",  data:campStats.map((r)=>({Campaign:r.name||r.id, Clicks:r.clicks, Conversions:r.conversions, "CVR %":cvr(r), Revenue:r.revenue, Payout:r.payout})) },
      { name:"By Publisher", data:pubStats.map((r)=>({Publisher:r.name||r.id, Clicks:r.clicks, Conversions:r.conversions, "CVR %":cvr(r), Revenue:r.revenue, Payout:r.payout})) },
    ], `trackier-stats-${statsStart}-to-${statsEnd}`);
  }

  useEffect(() => {
    if (tab==="campaigns") fetchList("campaigns");
    else if (tab==="publishers") fetchList("publishers");
    else if (tab==="stats") fetchStats();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Derived ──────────────────────────────────────────────────────────────

  const tC=pubStats.reduce((s,r)=>s+r.clicks,0);
  const tCv=pubStats.reduce((s,r)=>s+r.conversions,0);
  const tR=pubStats.reduce((s,r)=>s+r.revenue,0);
  const tP=pubStats.reduce((s,r)=>s+r.payout,0);
  const gCvr=tC>0?((tCv/tC)*100).toFixed(2):"0.00";

  const campCols = getColumns(tkCampRows, CAMP_PRIORITY);
  const pubCols  = getColumns(tkPubRows,  PUB_PRIORITY);

  const filterRows = (rows: Record<string,string>[]) => {
    const q = search.toLowerCase(); if (!q) return rows;
    return rows.filter((r) => Object.values(r).some((v) => v.toLowerCase().includes(q)));
  };
  const filteredCamps = filterRows(tkCampRows);
  const filteredPubs  = filterRows(tkPubRows);

  const drillSourceRows = drillMode==="campaign"?campStats:pubStats;
  const drillSelected   = drillSourceRows.find((r)=>r.id===drillId);

  function applyPreset(val: string) {
    setStatsPreset(val); if (val==="custom") return;
    const today=todayStr();
    const ago=(n:number)=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);
    const map:Record<string,[string,string]> = {
      today:[today,today], yesterday:[ago(1),ago(1)], last7:[ago(6),today], last30:[ago(29),today],
      thisMonth:[monthStartStr(),today],
      lastMonth:[
        (()=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return d.toISOString().slice(0,10)})(),
        (()=>{const d=new Date();d.setDate(0);return d.toISOString().slice(0,10)})(),
      ],
      last3Months:[ago(89),today], last6Months:[ago(179),today], lastYear:[ago(364),today],
    };
    const [s,e]=map[val]??[today,today]; setStatsStart(s); setStatsEnd(e);
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Trackier</h1>
          <p className="text-sm text-gray-500 mt-0.5">Live data from your Trackier account</p>
        </div>
        <div className="flex items-center gap-2">
          {tab==="campaigns" && tkCampRows.length>0 && <button onClick={()=>exportTab(tkCampRows,"trackier-campaigns")} className="btn-secondary btn-sm flex items-center gap-1.5"><DLIcon/> Export</button>}
          {tab==="publishers" && tkPubRows.length>0 && <button onClick={()=>exportTab(tkPubRows,"trackier-publishers")} className="btn-secondary btn-sm flex items-center gap-1.5"><DLIcon/> Export</button>}
          {tab==="stats" && statsFetched && (campStats.length>0||pubStats.length>0) && <button onClick={exportStats} className="btn-secondary btn-sm flex items-center gap-1.5"><DLIcon/> Export Excel</button>}
          <button
            onClick={()=>{
              if (tab==="stats"){setStatsFetched(false);fetchStats(true);}
              else{setFetchedList((p)=>{const s=new Set(Array.from(p));s.delete(tab);return s;});fetchList(tab as "campaigns"|"publishers",true);}
            }}
            disabled={listLoading||statsLoading}
            className="btn-secondary btn-sm flex items-center gap-1.5"
          >
            <svg className={`w-3.5 h-3.5 ${listLoading||statsLoading?"animate-spin":""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
            </svg>
            Refresh
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-xs text-gray-500 mb-1">Campaigns (Trackier)</p>
          <p className="text-2xl font-bold text-gray-900">{fetchedList.has("campaigns")?tkCampRows.length:"—"}</p>
          {fetchedList.has("campaigns") && <p className="text-xs text-green-600 mt-0.5">{tkCampRows.filter(r=>r.status?.toLowerCase()==="active").length} active</p>}
        </div>
        <div className="card p-4">
          <p className="text-xs text-gray-500 mb-1">Publishers (Trackier)</p>
          <p className="text-2xl font-bold text-gray-900">{fetchedList.has("publishers")?tkPubRows.length:"—"}</p>
          {fetchedList.has("publishers") && <p className="text-xs text-green-600 mt-0.5">{tkPubRows.filter(r=>r.status?.toLowerCase()==="active").length} active</p>}
        </div>
        <div className="card p-4">
          <p className="text-xs text-gray-500 mb-1">Clicks</p>
          <p className="text-2xl font-bold text-blue-600">{statsFetched?fmt(tC):"—"}</p>
          {statsFetched && <p className="text-xs text-gray-400 mt-0.5">CVR {gCvr}%</p>}
        </div>
        <div className="card p-4">
          <p className="text-xs text-gray-500 mb-1">Conversions</p>
          <p className="text-2xl font-bold text-purple-600">{statsFetched?fmt(tCv):"—"}</p>
          {statsFetched && <p className="text-xs text-gray-400 mt-0.5">Rev {fmtMoney(tR)}</p>}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-gray-200">
        {(["campaigns","publishers","stats"] as Tab[]).map((t)=>(
          <button key={t} onClick={()=>{setTab(t);setSearch("");}}
            className={`px-4 py-2 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${tab===t?"border-blue-600 text-blue-600":"border-transparent text-gray-500 hover:text-gray-700"}`}
          >
            {t}
            {t==="campaigns" && fetchedList.has("campaigns") && <span className="ml-1.5 text-xs bg-gray-100 text-gray-600 rounded-full px-1.5 py-0.5">{tkCampRows.length}</span>}
            {t==="publishers" && fetchedList.has("publishers") && <span className="ml-1.5 text-xs bg-gray-100 text-gray-600 rounded-full px-1.5 py-0.5">{tkPubRows.length}</span>}
          </button>
        ))}
      </div>

      {/* ── CAMPAIGNS TAB — all fields from Trackier ── */}
      {tab==="campaigns" && (
        <>
          <input className="input max-w-xs" placeholder="Search campaigns…" value={search} onChange={(e)=>setSearch(e.target.value)}/>
          <div className="card overflow-x-auto">
            {listLoading ? <div className="text-center py-14 text-sm text-gray-400">Loading from Trackier…</div>
            : listError   ? <div className="text-center py-10 text-sm text-red-600">{listError}</div>
            : filteredCamps.length===0 ? <div className="text-center py-14 text-sm text-gray-400">{search?"No results":"No campaigns found in Trackier"}</div>
            : (
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    {campCols.map((col)=>(
                      <th key={col} className="text-left px-3 py-2 border-r border-gray-200 whitespace-nowrap min-w-[80px]">
                        <span className="block text-gray-700 font-semibold text-xs">{friendlyLabel(col)}</span>
                        <span className="block text-gray-400 font-normal text-[10px]">{col}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredCamps.map((row,i)=>(
                    <tr key={row.id||i} className={`border-b border-gray-100 ${i%2===0?"bg-white":"bg-gray-50/40"} hover:bg-blue-50/20`}>
                      {campCols.map((col)=>(
                        <td key={col} className="px-3 py-2 border-r border-gray-100 whitespace-nowrap max-w-[220px]">
                          {col==="status" ? <StatusBadge s={row[col]}/>
                            : isUrlCol(col, row[col]||"") ? <CopyCell val={row[col]}/>
                            : <span className="truncate block max-w-[200px]">{row[col]||"—"}</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* ── PUBLISHERS TAB — all fields from Trackier ── */}
      {tab==="publishers" && (
        <>
          <input className="input max-w-xs" placeholder="Search publishers…" value={search} onChange={(e)=>setSearch(e.target.value)}/>
          <div className="card overflow-x-auto">
            {listLoading ? <div className="text-center py-14 text-sm text-gray-400">Loading from Trackier…</div>
            : listError   ? <div className="text-center py-10 text-sm text-red-600">{listError}</div>
            : filteredPubs.length===0 ? <div className="text-center py-14 text-sm text-gray-400">{search?"No results":"No publishers found in Trackier"}</div>
            : (
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    {pubCols.map((col)=>(
                      <th key={col} className="text-left px-3 py-2 border-r border-gray-200 whitespace-nowrap min-w-[80px]">
                        <span className="block text-gray-700 font-semibold text-xs">{friendlyLabel(col)}</span>
                        <span className="block text-gray-400 font-normal text-[10px]">{col}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredPubs.map((row,i)=>(
                    <tr key={row.id||i} className={`border-b border-gray-100 ${i%2===0?"bg-white":"bg-gray-50/40"} hover:bg-blue-50/20`}>
                      {pubCols.map((col)=>(
                        <td key={col} className="px-3 py-2 border-r border-gray-100 whitespace-nowrap max-w-[220px]">
                          {col==="status" ? <StatusBadge s={row[col]}/>
                            : isUrlCol(col, row[col]||"") ? <CopyCell val={row[col]}/>
                            : <span className="truncate block max-w-[200px]">{row[col]||"—"}</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {/* ── STATS TAB ── */}
      {tab==="stats" && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500 font-medium">From</label>
              <select className="input text-sm py-1.5" value={statsPreset} onChange={(e)=>applyPreset(e.target.value)}>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="last7">Last 7 days</option>
                <option value="last30">Last 30 days</option>
                <option value="thisMonth">This month</option>
                <option value="lastMonth">Last month</option>
                <option value="last3Months">Last 3 months</option>
                <option value="last6Months">Last 6 months</option>
                <option value="lastYear">Last year</option>
                <option value="custom">Specific dates…</option>
              </select>
              <input type="date" className="input text-sm py-1.5" value={statsStart} onChange={(e)=>{setStatsStart(e.target.value);setStatsPreset("custom");}}/>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500 font-medium">To</label>
              <input type="date" className="input text-sm py-1.5" value={statsEnd} onChange={(e)=>{setStatsEnd(e.target.value);setStatsPreset("custom");}}/>
            </div>
            <button onClick={()=>{setStatsFetched(false);fetchStats(true);}} disabled={statsLoading} className="btn-primary btn-sm">
              {statsLoading?"Loading…":"Load Stats"}
            </button>
          </div>

          {statsLoading ? (
            <div className="card text-center py-14 text-sm text-gray-400">Loading stats from Trackier…</div>
          ) : statsError ? (
            <div className="card text-center py-10">
              <p className="text-sm text-red-600 font-medium">{statsError}</p>
              <p className="text-xs text-gray-400 mt-1">Check Settings → Trackier Integration</p>
            </div>
          ) : !statsFetched ? (
            <div className="card text-center py-14 text-sm text-gray-400">Select a date range and click Load Stats</div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[{label:"Clicks",value:fmt(tC),color:"text-blue-600"},{label:"Conversions",value:fmt(tCv),color:"text-purple-600"},{label:"Revenue",value:fmtMoney(tR),color:"text-green-600"},{label:"Payout",value:fmtMoney(tP),color:"text-orange-500"}].map(({label,value,color})=>(
                  <div key={label} className="card p-3"><p className="text-xs text-gray-500">{label}</p><p className={`text-lg font-bold ${color}`}>{value}</p></div>
                ))}
              </div>

              <div>
                <h2 className="text-sm font-semibold text-gray-800 mb-2">
                  By Campaign
                  <span className="ml-2 font-normal text-gray-400 text-xs">Click + to expand publisher breakdown for that campaign</span>
                </h2>
                <StatsTable rows={campStats} label="Campaign" onRowClick={toggleCampDetail} detail={campDetail} subLabel="Publisher"
                  onSubExport={(name,rows)=>exportStatRows(rows,"Publisher",`campaign-${name.replace(/[^a-z0-9]/gi,"-")}-publishers`)}/>
              </div>

              <div>
                <h2 className="text-sm font-semibold text-gray-800 mb-2">
                  By Publisher / Affiliate
                  <span className="ml-2 font-normal text-gray-400 text-xs">Click + to expand campaign breakdown for that publisher</span>
                </h2>
                <StatsTable rows={pubStats} label="Publisher" onRowClick={togglePubDetail} detail={pubDetail} subLabel="Campaign"
                  onSubExport={(name,rows)=>exportStatRows(rows,"Campaign",`publisher-${name.replace(/[^a-z0-9]/gi,"-")}-campaigns`)}/>
              </div>

              {/* Specific Report */}
              <div className="card p-4">
                <h3 className="text-sm font-semibold text-gray-800 mb-3">Specific Campaign / Publisher Report</h3>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex rounded-md overflow-hidden border border-gray-200 text-xs font-medium">
                    <button className={`px-3 py-1.5 transition-colors ${drillMode==="campaign"?"bg-blue-600 text-white":"bg-white text-gray-600 hover:bg-gray-50"}`}
                      onClick={()=>{setDrillMode("campaign");setDrillId("");setDrillRows([]);setDrillError(null);}}>Campaign</button>
                    <button className={`px-3 py-1.5 border-l border-gray-200 transition-colors ${drillMode==="publisher"?"bg-blue-600 text-white":"bg-white text-gray-600 hover:bg-gray-50"}`}
                      onClick={()=>{setDrillMode("publisher");setDrillId("");setDrillRows([]);setDrillError(null);}}>Publisher</button>
                  </div>
                  <select className="input text-sm py-1.5 flex-1 min-w-48" value={drillId}
                    onChange={(e)=>{setDrillId(e.target.value);setDrillRows([]);setDrillError(null);}}>
                    <option value="">Select {drillMode}…</option>
                    {drillSourceRows.map((r)=><option key={r.id} value={r.id}>{r.name||r.id}</option>)}
                  </select>
                  <button onClick={loadDrillDown} disabled={!drillId||drillLoading} className="btn-primary btn-sm">
                    {drillLoading?"Loading…":"Load Report"}
                  </button>
                  {drillRows.length>0 && (
                    <button onClick={()=>{
                      const nk=drillMode==="campaign"?"Publisher":"Campaign";
                      exportStatRows(drillRows,nk,`${drillMode}-${(drillSelected?.name||drillId).replace(/[^a-z0-9]/gi,"-")}-breakdown`);
                    }} className="btn-secondary btn-sm flex items-center gap-1.5"><DLIcon/> Export</button>
                  )}
                </div>
                {drillError && <p className="text-sm text-red-600 mt-3">{drillError}</p>}
                {drillRows.length>0 && (
                  <div className="mt-4">
                    <p className="text-xs text-gray-500 mb-2">
                      {drillMode==="campaign"?"Publisher":"Campaign"} breakdown for:{" "}
                      <strong className="text-gray-800">{drillSelected?.name||drillId}</strong>
                      <span className="ml-2 text-gray-400">{statsStart} → {statsEnd}</span>
                    </p>
                    <StatsTable rows={drillRows} label={drillMode==="campaign"?"Publisher":"Campaign"}
                      onRowClick={()=>{}} detail={{}} subLabel=""/>
                  </div>
                )}
                {drillId && !drillLoading && drillRows.length===0 && !drillError && (
                  <p className="text-xs text-gray-400 mt-3">Click &quot;Load Report&quot; to fetch breakdown data.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
