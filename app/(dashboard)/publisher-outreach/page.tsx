"use client";

import React, { useEffect, useState, useRef } from "react";
import ImportExportBar from "@/components/ImportExportBar";
import { exportToCSV, exportToExcel } from "@/lib/export";

// ── Constants ──────────────────────────────────────────────────────────────

const PIPELINE_STAGES = [
  "To Contact", "Contacted", "Meeting Scheduled", "Negotiation", "Onboarded", "Paused",
] as const;
const ALL_STAGES = [...PIPELINE_STAGES, "Rejected"] as const;
type Tab = "pipeline" | "publishers" | "outreach" | "classic" | "templates" | "dashboard";

const CATEGORIES = ["", "Cashback/Rewards", "Comparison", "Affiliate Networks", "Content/Blog", "Email/SMS", "Media Buyers", "Incentive"];
const VERTICALS  = ["", "Finance", "Insurance", "E-commerce", "Gaming", "Education", "Health", "Travel", "Other"];
const MODELS     = ["", "CPL", "CPS", "CPA", "RevShare"];
const PRIORITIES = ["", "High", "Medium", "Low"];
const STAGE_OPTS = ["", ...ALL_STAGES];

const STAGE_COLOR: Record<string, string> = {
  "To Contact":        "bg-gray-100 text-gray-700 border-gray-300",
  "Contacted":         "bg-blue-100 text-blue-700 border-blue-300",
  "Meeting Scheduled": "bg-purple-100 text-purple-700 border-purple-300",
  "Negotiation":       "bg-amber-100 text-amber-700 border-amber-300",
  "Onboarded":         "bg-green-100 text-green-700 border-green-300",
  "Paused":            "bg-slate-100 text-slate-600 border-slate-300",
  "Rejected":          "bg-red-100 text-red-700 border-red-300",
};

const STAGE_HEADER_BG: Record<string, string> = {
  "To Contact":        "bg-gray-50 border-gray-200",
  "Contacted":         "bg-blue-50 border-blue-200",
  "Meeting Scheduled": "bg-purple-50 border-purple-200",
  "Negotiation":       "bg-amber-50 border-amber-200",
  "Onboarded":         "bg-green-50 border-green-200",
  "Paused":            "bg-slate-50 border-slate-200",
};

const PRIORITY_COLOR: Record<string, string> = {
  "High":   "bg-red-100 text-red-700",
  "Medium": "bg-amber-100 text-amber-700",
  "Low":    "bg-gray-100 text-gray-600",
};

const FIT_COLOR = (n: number) =>
  n >= 8 ? "text-green-600 font-bold" : n >= 5 ? "text-amber-600 font-semibold" : "text-red-500";

// ── Types ──────────────────────────────────────────────────────────────────

interface Publisher {
  id: string;
  companyName: string;
  contactName: string;
  emailId: string;
  phoneNumber: string;
  website: string;
  vertical: string;
  trafficType: string;
  category: string;
  city: string;
  preferredModel: string;
  fitScore: number | null;
  stage: string;
  priority: string;
  notes: string;
  followUpDate: string;
  lastContact: string;
  rbiAcknowledged: boolean;
  irdaiCompliant: boolean;
  fraudClauseSigned: boolean;
  leadQualitySlaAgreed: boolean;
  addedBy: string;
  dirty?: boolean;
}

function blank(): Publisher {
  return {
    id: "", companyName: "", contactName: "", emailId: "", phoneNumber: "",
    website: "", vertical: "", trafficType: "", category: "", city: "",
    preferredModel: "", fitScore: null, stage: "To Contact", priority: "Medium",
    notes: "", followUpDate: "", lastContact: "",
    rbiAcknowledged: false, irdaiCompliant: false,
    fraudClauseSigned: false, leadQualitySlaAgreed: false,
    addedBy: "", dirty: true,
  };
}

// ── Inline-edit cell components (same as old page) ─────────────────────────

function GI({ value, onChange, placeholder, type = "text" }: { value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return (
    <input type={type} className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
      value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} />
  );
}
function GS({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <select className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5 cursor-pointer"
      value={value} onChange={e => onChange(e.target.value)}>
      {options.map(o => <option key={o} value={o}>{o || "—"}</option>)}
    </select>
  );
}
function Cell({ value }: { value: string | number | null | undefined }) {
  return <span className="px-1 text-gray-700 text-xs">{value ?? <span className="text-gray-300">—</span>}</span>;
}
function GCB({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-1 cursor-pointer" title={label}>
      <input type="checkbox" className="w-3.5 h-3.5 accent-blue-600 rounded" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="text-[10px] text-gray-500">{label}</span>
    </label>
  );
}

// ── Email templates ────────────────────────────────────────────────────────

const TEMPLATES = [
  {
    id: "initial",
    label: "Initial Pitch",
    subject: "Partnership Opportunity — Credit Card & Insurance CPL Campaigns | Tyroo Digital",
    body: `Hi {{contactName}},

Hope you're doing well!

I'm reaching out from Tyroo Digital's Publisher Partnerships team. We work with leading brands in the credit card and insurance space on performance-based (CPL/CPS) campaigns across India, and {{companyName}} caught our attention as a strong potential partner.

We have active campaigns for top credit card issuers and insurance brands with competitive payouts — especially for quality leads from Tier-1 and Tier-2 cities.

Given {{companyName}}'s presence in {{city}} and your audience profile, we believe there's a strong fit. I'd love to share more details on payout structures, campaign creatives, and our lead quality standards.

Would you be open to a 15-minute call this week?

Warm regards,
Sagar Radia
Publisher Partnerships | Tyroo Digital
sagar.r@tyroo.com`,
  },
  {
    id: "followup",
    label: "Follow-Up",
    subject: "Following up — Tyroo Digital Partnership | {{companyName}}",
    body: `Hi {{contactName}},

I wanted to follow up on my earlier note about partnership opportunities with Tyroo Digital.

We're currently running high-volume CPL campaigns for credit cards and insurance products with some of India's largest banks and insurers. For publishers like {{companyName}}, our payout rates are competitive and we offer weekly settlements.

A few highlights:
• Payout: ₹200–₹800 per verified lead (depending on product)
• Campaign types: Credit Card, Term Life, Health, Motor Insurance
• Fraud protection and lead quality SLA built-in
• Dedicated account manager support

If this sounds interesting, I can share a campaign brief that fits your traffic mix. Just a quick 15-minute call is all it takes to get started.

Warm regards,
Sagar Radia
Publisher Partnerships | Tyroo Digital`,
  },
  {
    id: "onboarding",
    label: "Onboarding",
    subject: "Welcome to Tyroo Digital — Next Steps for {{companyName}}",
    body: `Hi {{contactName}},

Great to have {{companyName}} onboard as a Tyroo Digital publisher partner!

Here are the next steps to get your campaigns live:

1. Complete the Publisher Agreement (link below)
2. Submit your platform/property details for campaign approval
3. Review and acknowledge RBI Ad Guidelines and IRDAI Solicitation Norms
4. Sign the Fraud & Lead Quality SLA
5. Integrate tracking links (we'll send you a set post-approval)

Your dedicated account manager will reach out within 24 hours to walk you through the platform and activate your first campaign.

Expected go-live: within 3–5 business days of agreement completion.

Welcome aboard!

Warm regards,
Sagar Radia
Publisher Partnerships | Tyroo Digital
sagar.r@tyroo.com`,
  },
];

function fillTemplate(body: string, p: Publisher): string {
  return body
    .replace(/\{\{contactName\}\}/g, p.contactName || "there")
    .replace(/\{\{companyName\}\}/g, p.companyName || "your company")
    .replace(/\{\{city\}\}/g, p.city || "your city");
}

// ── Kanban Board ───────────────────────────────────────────────────────────

function KanbanBoard({
  publishers, onCardClick, onStageChange,
}: {
  publishers: Publisher[];
  onCardClick: (id: string) => void;
  onStageChange: (id: string, stage: string) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overStage,  setOverStage]  = useState<string | null>(null);

  function onDragStart(e: React.DragEvent, id: string) {
    setDraggingId(id); e.dataTransfer.effectAllowed = "move";
  }
  function onDrop(e: React.DragEvent, stage: string) {
    e.preventDefault();
    if (draggingId) onStageChange(draggingId, stage);
    setDraggingId(null); setOverStage(null);
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-4" style={{ minHeight: "520px" }}>
      {PIPELINE_STAGES.map(stage => {
        const cards = publishers.filter(p => p.stage === stage);
        const isOver = overStage === stage;
        return (
          <div key={stage}
            className={`flex-shrink-0 w-60 rounded-xl border-2 transition-colors ${STAGE_HEADER_BG[stage]} ${isOver ? "border-blue-400" : "border-transparent"}`}
            onDragOver={e => { e.preventDefault(); setOverStage(stage); }}
            onDragLeave={() => setOverStage(null)}
            onDrop={e => onDrop(e, stage)}>
            <div className={`px-3 py-2.5 rounded-t-xl border-b ${STAGE_HEADER_BG[stage]}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wide">{stage}</span>
                <span className="text-xs font-bold bg-white rounded-full px-2 py-0.5 text-gray-600 shadow-sm">{cards.length}</span>
              </div>
            </div>
            <div className="p-2 space-y-2 min-h-[440px]">
              {cards.map(p => (
                <div key={p.id} draggable
                  onDragStart={e => onDragStart(e, p.id)}
                  onDragEnd={() => { setDraggingId(null); setOverStage(null); }}
                  onClick={() => onCardClick(p.id)}
                  className={`bg-white rounded-lg border border-gray-200 p-3 cursor-pointer shadow-sm hover:shadow-md transition-all hover:border-blue-300 ${draggingId === p.id ? "opacity-40" : ""}`}>
                  <p className="text-sm font-semibold text-gray-800 leading-tight mb-1.5">{p.companyName}</p>
                  <div className="flex flex-wrap gap-1 mb-2">
                    {p.category && <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-200 font-medium">{p.category}</span>}
                    {p.preferredModel && <span className="text-[10px] px-1.5 py-0.5 bg-sky-50 text-sky-700 rounded-full border border-sky-200 font-medium">{p.preferredModel}</span>}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-gray-500">
                    <span>{p.contactName || "—"}</span>
                    <div className="flex items-center gap-1.5">
                      {p.priority && <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${PRIORITY_COLOR[p.priority]}`}>{p.priority}</span>}
                      {p.fitScore !== null && <span className={`text-xs font-bold ${FIT_COLOR(p.fitScore!)}`}>{p.fitScore}/10</span>}
                    </div>
                  </div>
                  {p.city && <p className="text-[10px] text-gray-400 mt-1">📍 {p.city}</p>}
                  {p.followUpDate && <p className="text-[10px] text-amber-600 mt-1 font-medium">📅 {new Date(p.followUpDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p>}
                  {(p.rbiAcknowledged || p.irdaiCompliant || p.fraudClauseSigned || p.leadQualitySlaAgreed) && (
                    <div className="flex gap-0.5 mt-1.5">
                      {p.rbiAcknowledged    && <span className="text-[10px] bg-green-100 text-green-600 px-1 rounded">RBI</span>}
                      {p.irdaiCompliant     && <span className="text-[10px] bg-green-100 text-green-600 px-1 rounded">IRDAI</span>}
                      {p.fraudClauseSigned  && <span className="text-[10px] bg-green-100 text-green-600 px-1 rounded">FC</span>}
                      {p.leadQualitySlaAgreed && <span className="text-[10px] bg-green-100 text-green-600 px-1 rounded">SLA</span>}
                    </div>
                  )}
                </div>
              ))}
              {cards.length === 0 && (
                <div className="flex items-center justify-center h-24 border-2 border-dashed border-gray-200 rounded-lg">
                  <p className="text-xs text-gray-300">Drop here</p>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Templates tab ──────────────────────────────────────────────────────────

function TemplatesTab({ publishers }: { publishers: Publisher[] }) {
  const [selectedPub, setSelectedPub] = useState("");
  const [copied, setCopied]           = useState<string | null>(null);
  const pub = publishers.find(p => p.id === selectedPub);

  function copy(text: string, id: string) {
    navigator.clipboard.writeText(text).then(() => { setCopied(id); setTimeout(() => setCopied(null), 1800); });
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <div className="w-72">
          <label className="label">Auto-fill from publisher</label>
          <select className="select" value={selectedPub} onChange={e => setSelectedPub(e.target.value)}>
            <option value="">Select publisher to auto-fill…</option>
            {publishers.map(p => <option key={p.id} value={p.id}>{p.companyName}{p.contactName ? ` (${p.contactName})` : ""}</option>)}
          </select>
        </div>
        {pub && (
          <div className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
            <span className="font-medium">{pub.companyName}</span>
            {pub.city && <span className="ml-2">📍 {pub.city}</span>}
            {pub.category && <span className="ml-2 text-indigo-600">{pub.category}</span>}
          </div>
        )}
      </div>
      {TEMPLATES.map(tpl => {
        const filledBody    = pub ? fillTemplate(tpl.body, pub)    : tpl.body;
        const filledSubject = pub ? fillTemplate(tpl.subject, pub) : tpl.subject;
        return (
          <div key={tpl.id} className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-200">
              <div>
                <p className="text-sm font-semibold text-gray-800">{tpl.label}</p>
                <p className="text-xs text-gray-500 mt-0.5">Subject: <span className="text-gray-700">{filledSubject}</span></p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => copy(`Subject: ${filledSubject}\n\n${filledBody}`, `${tpl.id}-all`)}
                  className="btn-secondary btn-sm">{copied === `${tpl.id}-all` ? "✓ Copied!" : "Copy Email"}</button>
                <button onClick={() => copy(filledSubject, `${tpl.id}-sub`)}
                  className="btn-secondary btn-sm text-xs">{copied === `${tpl.id}-sub` ? "✓" : "Subject only"}</button>
              </div>
            </div>
            <pre className="p-4 text-sm text-gray-700 whitespace-pre-wrap font-sans leading-relaxed bg-white max-h-72 overflow-y-auto">{filledBody}</pre>
          </div>
        );
      })}
    </div>
  );
}

// ── Dashboard tab ──────────────────────────────────────────────────────────

function DashboardTab({ publishers }: { publishers: Publisher[] }) {
  const [cplRate,      setCplRate]      = useState(400);
  const [dailyLeads,   setDailyLeads]   = useState(50);
  const [approvalRate, setApprovalRate] = useState(65);
  const [fraudRate,    setFraudRate]    = useState(5);

  const total      = publishers.length;
  const onboarded  = publishers.filter(p => p.stage === "Onboarded").length;
  const inPipeline = publishers.filter(p => ["Contacted","Meeting Scheduled","Negotiation"].includes(p.stage)).length;
  const highPri    = publishers.filter(p => p.priority === "High").length;
  const netLeads   = dailyLeads * (approvalRate / 100) * (1 - fraudRate / 100);
  const monthlyRev = Math.round(netLeads * 30 * cplRate);
  const pipeVal    = Math.round(inPipeline * dailyLeads * 0.4 * (approvalRate / 100) * (1 - fraudRate / 100) * 30 * cplRate);

  const stageCount: Record<string, number> = {};
  const catCount:   Record<string, number> = {};
  for (const p of publishers) {
    stageCount[p.stage || "—"] = (stageCount[p.stage || "—"] ?? 0) + 1;
    if (p.category) catCount[p.category] = (catCount[p.category] ?? 0) + 1;
  }
  const maxS = Math.max(...Object.values(stageCount), 1);
  const maxC = Math.max(...Object.values(catCount), 1);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: "Total Publishers", value: total,      color: "text-gray-800" },
          { label: "Onboarded",        value: onboarded,  color: "text-green-600" },
          { label: "In Pipeline",      value: inPipeline, color: "text-blue-600" },
          { label: "High Priority",    value: highPri,    color: "text-red-500" },
        ].map(({ label, value, color }) => (
          <div key={label} className="card p-4">
            <p className="text-xs text-gray-500 mb-1">{label}</p>
            <p className={`text-3xl font-bold ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="card p-5">
        <p className="text-sm font-semibold text-gray-800 mb-4">💰 Pipeline Value Calculator</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5">
          {[["CPL Rate (₹)", cplRate, setCplRate],["Daily Leads/publisher", dailyLeads, setDailyLeads],["Approval Rate (%)", approvalRate, setApprovalRate],["Fraud Rate (%)", fraudRate, setFraudRate]].map(([lbl, val, set]) => (
            <div key={String(lbl)}>
              <label className="label">{String(lbl)}</label>
              <input type="number" className="input" value={Number(val)} onChange={e => (set as (n: number) => void)(+e.target.value)} />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
            <p className="text-xs text-green-600 font-medium mb-1">Onboarded Monthly Rev</p>
            <p className="text-2xl font-bold text-green-700">₹{(onboarded * monthlyRev / Math.max(onboarded, 1)).toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-green-500 mt-0.5">{onboarded} publishers @ ₹{cplRate}/lead</p>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-center">
            <p className="text-xs text-blue-600 font-medium mb-1">Pipeline Potential</p>
            <p className="text-2xl font-bold text-blue-700">₹{pipeVal.toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-blue-500 mt-0.5">{inPipeline} pipeline publishers if onboarded</p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-center">
            <p className="text-xs text-amber-600 font-medium mb-1">Net Leads/Day</p>
            <p className="text-2xl font-bold text-amber-700">{Math.round(netLeads * onboarded)}</p>
            <p className="text-[10px] text-amber-500 mt-0.5">after approval + fraud filters</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="card p-5">
          <p className="text-sm font-semibold text-gray-800 mb-4">Pipeline Stage Distribution</p>
          <div className="space-y-3">
            {ALL_STAGES.map(stage => {
              const n   = stageCount[stage] ?? 0;
              const pct = Math.round((n / Math.max(total, 1)) * 100);
              const bar = stage === "Onboarded" ? "bg-green-500" : ["Rejected","Paused"].includes(stage) ? "bg-gray-400" : "bg-blue-500";
              return (
                <div key={stage}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-gray-600 font-medium">{stage}</span>
                    <span className="text-gray-500">{n} <span className="text-gray-300">({pct}%)</span></span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${bar}`} style={{ width: `${(n / maxS) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="card p-5">
          <p className="text-sm font-semibold text-gray-800 mb-4">By Publisher Category</p>
          {Object.keys(catCount).length === 0
            ? <p className="text-sm text-gray-400">No categories assigned yet</p>
            : (
              <div className="space-y-3">
                {Object.entries(catCount).sort((a,b) => b[1]-a[1]).map(([cat, n]) => (
                  <div key={cat}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-gray-600 font-medium">{cat}</span>
                      <span className="text-gray-500">{n}</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(n / maxC) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        </div>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────

export default function PublisherBDPage() {
  const [rows,       setRows]       = useState<Publisher[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [saving,     setSaving]     = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [editingSet, setEditingSet] = useState<Set<number>>(new Set());
  const [snapshots,  setSnapshots]  = useState<Record<number, Publisher>>({});
  const [tab,        setTab]        = useState<Tab>("pipeline");
  const [search,     setSearch]     = useState("");
  const [stageF,     setStageF]     = useState("");
  const [catF,       setCatF]       = useState("");
  const [modelF,     setModelF]     = useState("");
  const [priorityF,  setPriorityF]  = useState("");
  const [highlight,  setHighlight]  = useState<string | null>(null);
  const [selected,   setSelected]   = useState<Set<number>>(new Set());
  const [importing,  setImporting]  = useState(false);
  const [outSearch,  setOutSearch]  = useState("");
  const [outStageF,  setOutStageF]  = useState("");
  const [clsSearch,  setClsSearch]  = useState("");
  const [clsStage,   setClsStage]   = useState("");
  const [clsPri,     setClsPri]     = useState("");
  const migrated = useRef(false);

  // ── Load ──────────────────────────────────────────────────────────────────

  async function load() {
    setLoading(true);
    const res  = await fetch("/api/publisher-outreach");
    const data = await res.json();
    setRows((data as Record<string, unknown>[]).map(r => ({
      id:              String(r.id ?? ""),
      companyName:     String(r.companyName ?? ""),
      contactName:     String(r.contactName ?? ""),
      emailId:         String(r.emailId ?? ""),
      phoneNumber:     String(r.phoneNumber ?? ""),
      website:         String(r.website ?? ""),
      vertical:        String(r.vertical ?? ""),
      trafficType:     String(r.trafficType ?? ""),
      category:        String(r.category ?? ""),
      city:            String(r.city ?? ""),
      preferredModel:  String(r.preferredModel ?? ""),
      fitScore:        r.fitScore != null ? Number(r.fitScore) : null,
      stage:           String(r.stage ?? ""),
      priority:        String(r.priority ?? ""),
      notes:           String(r.notes ?? ""),
      followUpDate:    r.followUpDate ? String(r.followUpDate).slice(0, 10) : "",
      lastContact:     r.lastContact  ? String(r.lastContact).slice(0, 10) : "",
      rbiAcknowledged:     Boolean(r.rbiAcknowledged),
      irdaiCompliant:      Boolean(r.irdaiCompliant),
      fraudClauseSigned:   Boolean(r.fraudClauseSigned),
      leadQualitySlaAgreed:Boolean(r.leadQualitySlaAgreed),
      addedBy: (r.createdBy as { name?: string } | null)?.name ?? "",
      dirty: false,
    })));
    setEditingSet(new Set());
    setSnapshots({});
    setLoading(false);
  }

  useEffect(() => {
    if (!migrated.current) {
      migrated.current = true;
      fetch("/api/publisher-outreach/migrate-stages", { method: "POST" })
        .then(() => load()).catch(() => load());
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Row update helpers ────────────────────────────────────────────────────

  function upd(idx: number, field: keyof Publisher, value: unknown) {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, [field]: value, dirty: true } : r));
  }

  function startEdit(idx: number) {
    setEditingSet(prev => new Set(Array.from(prev).concat(idx)));
    setSnapshots(prev => ({ ...prev, [idx]: { ...rows[idx] } }));
  }

  function cancelEdit(idx: number) {
    setEditingSet(prev => { const s = new Set(prev); s.delete(idx); return s; });
    if (snapshots[idx]) {
      setRows(prev => prev.map((r, i) => i === idx ? { ...snapshots[idx], dirty: false } : r));
      setSnapshots(prev => { const s = { ...prev }; delete s[idx]; return s; });
    } else {
      setRows(prev => prev.filter((_, i) => i !== idx));
    }
  }

  async function saveRow(idx: number) {
    const row = rows[idx];
    if (!row.companyName.trim()) { alert("Company name is required"); return; }
    setSaving(true);
    const payload = {
      companyName: row.companyName, contactName: row.contactName || null,
      emailId: row.emailId || null, phoneNumber: row.phoneNumber || null,
      website: row.website || null, vertical: row.vertical || null,
      trafficType: row.trafficType || null, category: row.category || null,
      city: row.city || null, preferredModel: row.preferredModel || null,
      fitScore: row.fitScore ?? null, stage: row.stage || null,
      priority: row.priority || null, notes: row.notes || null,
      followUpDate: row.followUpDate || null, lastContact: row.lastContact || null,
      rbiAcknowledged: row.rbiAcknowledged, irdaiCompliant: row.irdaiCompliant,
      fraudClauseSigned: row.fraudClauseSigned, leadQualitySlaAgreed: row.leadQualitySlaAgreed,
    };
    if (row.id) {
      await fetch(`/api/publisher-outreach/${row.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setRows(prev => prev.map((r, i) => i === idx ? { ...r, dirty: false } : r));
    } else {
      const res = await fetch("/api/publisher-outreach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const created = await res.json();
      setRows(prev => prev.map((r, i) => i === idx ? { ...r, id: created.id, addedBy: created.createdBy?.name || "", dirty: false } : r));
    }
    setEditingSet(prev => { const s = new Set(prev); s.delete(idx); return s; });
    setSnapshots(prev => { const s = { ...prev }; delete s[idx]; return s; });
    setSaving(false);
    setSavedCount(n => n + 1);
    setTimeout(() => setSavedCount(0), 3000);
  }

  async function saveAll() {
    const dirty = rows.map((r, i) => i).filter(i => rows[i].dirty);
    if (!dirty.length) return;
    setSaving(true);
    for (const idx of dirty) await saveRow(idx);
    setSaving(false);
  }

  async function bulkArchive() {
    if (!selected.size || !confirm(`Archive ${selected.size} record${selected.size !== 1 ? "s" : ""}?`)) return;
    const idxList = Array.from(selected).sort((a, b) => b - a);
    const ids = idxList.map(i => rows[i].id).filter(Boolean);
    if (ids.length > 0) {
      await fetch("/api/publisher-outreach/bulk", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
    }
    setRows(prev => prev.filter((_, i) => !selected.has(i)));
    setSelected(new Set());
  }

  async function handleImport(importedRows: Record<string, unknown>[], mode: "update" | "create") {
    setImporting(true);
    const res = await fetch("/api/publisher-outreach/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: importedRows, mode }) });
    setImporting(false);
    await load();
    return res.ok ? res.json() : undefined;
  }

  function addRow() {
    setTab("publishers");
    const idx = rows.length;
    setRows(prev => [...prev, blank()]);
    setEditingSet(prev => new Set(Array.from(prev).concat(idx)));
  }

  async function handleDelete(idx: number) {
    const row = rows[idx];
    if (!confirm("Archive this publisher?")) return;
    if (row.id) await fetch(`/api/publisher-outreach/${row.id}`, { method: "DELETE" });
    setRows(prev => prev.filter((_, i) => i !== idx));
    setEditingSet(prev => { const s = new Set(prev); s.delete(idx); return s; });
  }

  async function handleStageChange(id: string, stage: string) {
    setRows(prev => prev.map(r => r.id === id ? { ...r, stage } : r));
    await fetch(`/api/publisher-outreach/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage }),
    });
  }

  // ── Kanban card click → switch to publishers tab, highlight row ───────────
  function handleCardClick(id: string) {
    setTab("publishers");
    setHighlight(id);
    setTimeout(() => setHighlight(null), 3000);
  }

  // ── Filters ───────────────────────────────────────────────────────────────
  const filteredIdx = rows.map((r, i) => i).filter(i => {
    const r = rows[i];
    const q = search.toLowerCase();
    if (q && !r.companyName.toLowerCase().includes(q) && !r.contactName.toLowerCase().includes(q)) return false;
    if (stageF    && r.stage !== stageF) return false;
    if (catF      && r.category !== catF) return false;
    if (modelF    && r.preferredModel !== modelF) return false;
    if (priorityF && r.priority !== priorityF) return false;
    return true;
  });

  const dirtyCount = rows.filter(r => r.dirty).length;

  // ── Export ────────────────────────────────────────────────────────────────
  function exportCSV() {
    exportToCSV(rows.filter(r => r.id).map(r => ({
      Company: r.companyName, Category: r.category, City: r.city,
      Contact: r.contactName, Email: r.emailId, Phone: r.phoneNumber,
      Website: r.website, Model: r.preferredModel, Vertical: r.vertical,
      Stage: r.stage, Priority: r.priority, FitScore: r.fitScore ?? "",
      Notes: r.notes, RBI: r.rbiAcknowledged ? "Yes" : "No",
      IRDAI: r.irdaiCompliant ? "Yes" : "No",
      FraudClause: r.fraudClauseSigned ? "Yes" : "No",
      LeadSLA: r.leadQualitySlaAgreed ? "Yes" : "No",
    })), "publisher_bd_pipeline");
  }

  // ── Summary counts ────────────────────────────────────────────────────────
  const total      = rows.length;
  const onboarded  = rows.filter(r => r.stage === "Onboarded").length;
  const inPipeline = rows.filter(r => ["Contacted","Meeting Scheduled","Negotiation"].includes(r.stage)).length;

  const TABS: { id: Tab; label: string; icon: string }[] = [
    { id: "pipeline",   label: "Pipeline",   icon: "🗂" },
    { id: "publishers", label: "Publishers", icon: "🏢" },
    { id: "outreach",   label: "BD Outreach",icon: "📋" },
    { id: "classic",    label: "Classic View",icon: "🗒" },
    { id: "templates",  label: "Templates",  icon: "✉️" },
    { id: "dashboard",  label: "Dashboard",  icon: "📊" },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Affiliate Publisher BD Pipeline</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {total} publishers · {onboarded} onboarded · {inPipeline} in pipeline
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={addRow} className="btn-secondary btn-sm">+ Add Row</button>
          <button onClick={saveAll} disabled={saving || dirtyCount === 0} className="btn-primary btn-sm">
            {saving ? "Saving…" : savedCount > 0 ? `Saved ${savedCount} ✓` : dirtyCount > 0 ? `Save All (${dirtyCount})` : "Save All"}
          </button>
        </div>
      </div>

      {/* Stage pills — click to filter the active table tab */}
      <div className="flex flex-wrap gap-2">
        {ALL_STAGES.map(s => {
          const n      = rows.filter(r => r.stage === s).length;
          const active = (tab === "publishers" && stageF === s) || (tab === "outreach" && outStageF === s);
          return (
            <button key={s} onClick={() => {
              if (tab === "pipeline" || tab === "templates" || tab === "dashboard") {
                setTab("outreach"); setOutStageF(s);
              } else if (tab === "publishers") {
                setStageF(stageF === s ? "" : s);
              } else {
                setOutStageF(outStageF === s ? "" : s);
              }
            }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${STAGE_COLOR[s] ?? "bg-gray-100 text-gray-600 border-gray-300"} ${active ? "ring-2 ring-offset-1 ring-blue-400" : ""}`}>
              {s} <span className="font-bold">{n}</span>
            </button>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 overflow-x-auto">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex-shrink-0 flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors
              ${tab === t.id ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-700"}`}>
            <span>{t.icon}</span> {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card text-center py-14 text-sm text-gray-400">Loading publishers…</div>
      ) : (
        <>
          {/* ── Pipeline ── */}
          {tab === "pipeline" && (
            <KanbanBoard publishers={rows.filter(r => r.id)} onCardClick={handleCardClick} onStageChange={handleStageChange} />
          )}

          {/* ── Publishers inline table ── */}
          {tab === "publishers" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 items-center">
                <input className="input w-52" placeholder="Search name / company…" value={search} onChange={e => setSearch(e.target.value)} />
                <select className="select w-40" value={stageF} onChange={e => setStageF(e.target.value)}>
                  <option value="">All Stages</option>
                  {ALL_STAGES.map(s => <option key={s}>{s}</option>)}
                </select>
                <select className="select w-44" value={catF} onChange={e => setCatF(e.target.value)}>
                  <option value="">All Categories</option>
                  {CATEGORIES.filter(Boolean).map(c => <option key={c}>{c}</option>)}
                </select>
                <select className="select w-28" value={modelF} onChange={e => setModelF(e.target.value)}>
                  <option value="">All Models</option>
                  {MODELS.filter(Boolean).map(m => <option key={m}>{m}</option>)}
                </select>
                <select className="select w-28" value={priorityF} onChange={e => setPriorityF(e.target.value)}>
                  <option value="">Priority</option>
                  {PRIORITIES.filter(Boolean).map(p => <option key={p}>{p}</option>)}
                </select>
                <div className="flex-1" />
                <button onClick={exportCSV} className="btn-secondary btn-sm flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
                  Export CSV
                </button>
              </div>
              <p className="text-xs text-gray-400">{filteredIdx.length} of {total} publishers</p>

              <div className="card overflow-x-auto">
                <table className="w-full text-xs border-collapse" style={{ minWidth: "3000px" }}>
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-left">
                      {["Company","Category","City","Contact","Email","Phone","Website","Model","Vertical","Traffic","Stage","Priority","Fit","Follow-up","Last Contact","Notes","RBI","IRDAI","Fraud Clause","Lead SLA","Actions"].map(h => (
                        <th key={h} className="px-3 py-2.5 text-gray-500 font-medium border-r border-gray-200 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredIdx.length === 0 ? (
                      <tr><td colSpan={21} className="text-center py-10 text-gray-400">
                        {rows.length === 0 ? 'No records — click "+ Add Row"' : "No results"}
                      </td></tr>
                    ) : filteredIdx.map((idx, di) => {
                      const r   = rows[idx];
                      const isE = editingSet.has(idx);
                      const isHighlighted = highlight === r.id;
                      return (
                        <tr key={idx} className={`border-b border-gray-100 transition-colors
                          ${isHighlighted ? "bg-yellow-50 ring-2 ring-inset ring-yellow-300" : isE ? "bg-blue-50/60" : r.dirty ? "bg-amber-50" : di % 2 === 0 ? "bg-white" : "bg-gray-50/40"}
                          hover:bg-blue-50/30`}>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[140px]">{isE ? <GI value={r.companyName} onChange={v => upd(idx,"companyName",v)} placeholder="Company name" /> : <Cell value={r.companyName} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[150px]">{isE ? <GS value={r.category} onChange={v => upd(idx,"category",v)} options={CATEGORIES} /> : r.category ? <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-200">{r.category}</span> : <Cell value="" />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[110px]">{isE ? <GI value={r.city} onChange={v => upd(idx,"city",v)} placeholder="City" /> : <Cell value={r.city} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[130px]">{isE ? <GI value={r.contactName} onChange={v => upd(idx,"contactName",v)} placeholder="Contact name" /> : <Cell value={r.contactName} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[160px]">{isE ? <GI value={r.emailId} onChange={v => upd(idx,"emailId",v)} placeholder="email@…" /> : <Cell value={r.emailId} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[120px]">{isE ? <GI value={r.phoneNumber} onChange={v => upd(idx,"phoneNumber",v)} placeholder="+91…" /> : <Cell value={r.phoneNumber} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[130px]">{isE ? <GI value={r.website} onChange={v => upd(idx,"website",v)} placeholder="https://…" /> : <Cell value={r.website} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[110px]">{isE ? <GS value={r.preferredModel} onChange={v => upd(idx,"preferredModel",v)} options={MODELS} /> : r.preferredModel ? <span className="text-[10px] px-1.5 py-0.5 bg-sky-50 text-sky-700 rounded-full border border-sky-200">{r.preferredModel}</span> : <Cell value="" />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[120px]">{isE ? <GS value={r.vertical} onChange={v => upd(idx,"vertical",v)} options={VERTICALS} /> : <Cell value={r.vertical} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[120px]">{isE ? <GI value={r.trafficType} onChange={v => upd(idx,"trafficType",v)} placeholder="Display…" /> : <Cell value={r.trafficType} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[140px]">
                            {isE ? <GS value={r.stage} onChange={v => upd(idx,"stage",v)} options={STAGE_OPTS} />
                              : r.stage ? <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${STAGE_COLOR[r.stage] ?? "bg-gray-100 text-gray-600 border-gray-300"}`}>{r.stage}</span> : <Cell value="" />}
                          </td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[100px]">
                            {isE ? <GS value={r.priority} onChange={v => upd(idx,"priority",v)} options={PRIORITIES} />
                              : r.priority ? <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${PRIORITY_COLOR[r.priority]}`}>{r.priority}</span> : <Cell value="" />}
                          </td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[70px] text-center">
                            {isE ? <input type="number" min={1} max={10} className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5 text-center" value={r.fitScore ?? ""} onChange={e => upd(idx,"fitScore", e.target.value ? Number(e.target.value) : null)} />
                              : r.fitScore !== null ? <span className={`text-xs font-bold ${FIT_COLOR(r.fitScore!)}`}>{r.fitScore}</span> : <Cell value="" />}
                          </td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[120px]">{isE ? <GI type="date" value={r.followUpDate} onChange={v => upd(idx,"followUpDate",v)} /> : <Cell value={r.followUpDate ? new Date(r.followUpDate).toLocaleDateString("en-IN") : ""} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[120px]">{isE ? <GI type="date" value={r.lastContact} onChange={v => upd(idx,"lastContact",v)} /> : <Cell value={r.lastContact ? new Date(r.lastContact).toLocaleDateString("en-IN") : ""} />}</td>
                          <td className="px-2 py-1 border-r border-gray-100 min-w-[160px]">{isE ? <GI value={r.notes} onChange={v => upd(idx,"notes",v)} placeholder="Notes…" /> : <Cell value={r.notes} />}</td>
                          {/* Compliance checkboxes */}
                          <td className="px-2 py-1 border-r border-gray-100 text-center">
                            {isE ? <GCB checked={r.rbiAcknowledged} onChange={v => upd(idx,"rbiAcknowledged",v)} label="" />
                              : <span className={r.rbiAcknowledged ? "text-green-500 font-bold" : "text-gray-200"}>✓</span>}
                          </td>
                          <td className="px-2 py-1 border-r border-gray-100 text-center">
                            {isE ? <GCB checked={r.irdaiCompliant} onChange={v => upd(idx,"irdaiCompliant",v)} label="" />
                              : <span className={r.irdaiCompliant ? "text-green-500 font-bold" : "text-gray-200"}>✓</span>}
                          </td>
                          <td className="px-2 py-1 border-r border-gray-100 text-center">
                            {isE ? <GCB checked={r.fraudClauseSigned} onChange={v => upd(idx,"fraudClauseSigned",v)} label="" />
                              : <span className={r.fraudClauseSigned ? "text-green-500 font-bold" : "text-gray-200"}>✓</span>}
                          </td>
                          <td className="px-2 py-1 border-r border-gray-100 text-center">
                            {isE ? <GCB checked={r.leadQualitySlaAgreed} onChange={v => upd(idx,"leadQualitySlaAgreed",v)} label="" />
                              : <span className={r.leadQualitySlaAgreed ? "text-green-500 font-bold" : "text-gray-200"}>✓</span>}
                          </td>
                          <td className="px-2 py-1.5 text-center min-w-[110px]">
                            {isE ? (
                              <div className="flex items-center justify-center gap-1">
                                <button onClick={() => saveRow(idx)} disabled={saving} className="btn-primary btn-sm !py-0.5 !px-2 text-xs">Save</button>
                                <button onClick={() => cancelEdit(idx)} className="btn-secondary btn-sm !py-0.5 !px-2 text-xs">Cancel</button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-center gap-1">
                                <button onClick={() => startEdit(idx)} className="btn-secondary btn-sm !py-0.5 !px-2 text-xs">Edit</button>
                                <button onClick={() => handleDelete(idx)} className="text-red-400 hover:text-red-600" title="Archive">
                                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── BD Outreach tab — original simple table view ── */}
          {tab === "outreach" && (() => {
            const OUTREACH_STAGES = ["Lead", "Contacted", "Interested", "Negotiating", "Onboarded", "Rejected"];
            const stageColorOld: Record<string, string> = {
              Onboarded: "badge-green", Rejected: "badge-red",
              Interested: "badge-blue", Negotiating: "badge-blue",
            };
            const priBadge: Record<string, string> = { High: "badge-red", Medium: "badge-yellow", Low: "badge-gray" };

            const outFiltered = rows.map((r, i) => i).filter(i => {
              const r = rows[i];
              const q = outSearch.toLowerCase();
              if (q && !r.companyName.toLowerCase().includes(q) && !r.contactName.toLowerCase().includes(q) && !r.emailId.toLowerCase().includes(q)) return false;
              if (outStageF && r.stage !== outStageF) return false;
              return true;
            });

            const allSel = outFiltered.length > 0 && outFiltered.every(i => selected.has(i));

            function outAddRow() {
              const idx = rows.length;
              setRows(prev => [...prev, blank()]);
              setEditingSet(prev => new Set(Array.from(prev).concat(idx)));
            }

            function handleExportExcel() {
              exportToExcel(rows.filter(r => r.id).map(r => ({
                id: r.id, companyName: r.companyName, contactName: r.contactName,
                emailId: r.emailId, phoneNumber: r.phoneNumber, website: r.website,
                vertical: r.vertical, trafficType: r.trafficType, stage: r.stage,
                priority: r.priority, notes: r.notes,
                followUpDate: r.followUpDate, lastContact: r.lastContact,
              })), "publisher_outreach");
            }

            function handleExportCSV2() {
              exportToCSV(rows.filter(r => r.id).map(r => ({
                id: r.id, companyName: r.companyName, contactName: r.contactName,
                emailId: r.emailId, stage: r.stage, priority: r.priority,
              })), "publisher_outreach");
            }

            return (
              <div className="space-y-4">
                {/* Stage count cards */}
                <div className="grid grid-cols-3 lg:grid-cols-6 gap-3">
                  {[...OUTREACH_STAGES, ...ALL_STAGES].filter((v, i, a) => a.indexOf(v) === i).map(s => {
                    const count = rows.filter(r => r.stage === s).length;
                    if (count === 0) return null;
                    return (
                      <button key={s} onClick={() => setOutStageF(outStageF === s ? "" : s)}
                        className={`card p-3 text-center transition-all hover:shadow-md ${outStageF === s ? "ring-2 ring-blue-500" : ""}`}>
                        <p className="text-lg font-bold text-gray-800">{count}</p>
                        <p className="text-xs text-gray-500">{s}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Search + filters + Import/Export */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <input className="input max-w-xs" placeholder="Search publishers…" value={outSearch} onChange={e => setOutSearch(e.target.value)} />
                    <select className="select w-44" value={outStageF} onChange={e => setOutStageF(e.target.value)}>
                      <option value="">All Stages</option>
                      {[...OUTREACH_STAGES, ...ALL_STAGES].filter((v, i, a) => a.indexOf(v) === i).map(s => <option key={s}>{s}</option>)}
                    </select>
                  </div>
                  <ImportExportBar onImport={handleImport} onExportExcel={handleExportExcel} onExportCSV={handleExportCSV2} templateEntity="publisher-outreach" importing={importing} />
                </div>

                {/* Bulk action bar */}
                {selected.size > 0 && (
                  <div className="flex items-center gap-3 bg-slate-800 text-white px-4 py-2.5 rounded-lg">
                    <span className="text-sm font-medium">{selected.size} selected</span>
                    <button onClick={bulkArchive} className="text-sm text-red-300 hover:text-red-200 font-medium">Archive selected</button>
                    <button onClick={() => setSelected(new Set())} className="text-sm text-slate-400 hover:text-white ml-auto">Clear</button>
                  </div>
                )}

                {/* Outreach table */}
                <div className="card overflow-x-auto">
                  <table className="w-full text-xs border-collapse" style={{ minWidth: "2400px" }}>
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200">
                        <th className="w-8 text-center px-2 py-2 text-gray-500 font-medium border-r border-gray-200">
                          <input type="checkbox" checked={allSel}
                            onChange={e => setSelected(e.target.checked ? new Set(outFiltered) : new Set())}
                            className="w-3.5 h-3.5 rounded" />
                        </th>
                        {["ID","Company Name","Contact","Email","Phone","Website","Vertical","Traffic Type","Stage","Priority","Follow-up","Last Contact","Notes","Added By","Actions"].map(h => (
                          <th key={h} className="min-w-[100px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200 whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {outFiltered.length === 0 ? (
                        <tr><td colSpan={16} className="text-center py-10 text-gray-400">
                          {rows.length === 0 ? 'No records — click "+ Add Row"' : "No results"}
                        </td></tr>
                      ) : outFiltered.map((idx, di) => {
                        const r   = rows[idx];
                        const isE = editingSet.has(idx);
                        return (
                          <tr key={idx} className={`border-b border-gray-100 ${isE ? "bg-blue-50/60" : r.dirty ? "bg-amber-50" : di % 2 === 0 ? "bg-white" : "bg-gray-50/40"} hover:bg-blue-50/30`}>
                            <td className="text-center px-2 py-1.5 border-r border-gray-100">
                              <input type="checkbox" checked={selected.has(idx)} onChange={() => setSelected(prev => { const s = new Set(prev); s.has(idx) ? s.delete(idx) : s.add(idx); return s; })} className="w-3.5 h-3.5 rounded" />
                            </td>
                            <td className="px-3 py-1.5 font-mono text-gray-400 border-r border-gray-100 whitespace-nowrap">
                              {r.id ? r.id.slice(0, 8) + "…" : <span className="italic text-gray-300">new</span>}
                            </td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[160px]">{isE ? <GI value={r.companyName} onChange={v => upd(idx,"companyName",v)} placeholder="Company name" /> : <Cell value={r.companyName} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[130px]">{isE ? <GI value={r.contactName} onChange={v => upd(idx,"contactName",v)} placeholder="Contact name" /> : <Cell value={r.contactName} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[170px]">{isE ? <GI value={r.emailId} onChange={v => upd(idx,"emailId",v)} placeholder="email@…" /> : <Cell value={r.emailId} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[120px]">{isE ? <GI value={r.phoneNumber} onChange={v => upd(idx,"phoneNumber",v)} placeholder="+91…" /> : <Cell value={r.phoneNumber} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[130px]">{isE ? <GI value={r.website} onChange={v => upd(idx,"website",v)} placeholder="https://…" /> : <Cell value={r.website} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[130px]">{isE ? <GS value={r.vertical} onChange={v => upd(idx,"vertical",v)} options={VERTICALS} /> : <Cell value={r.vertical} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[140px]">{isE ? <GI value={r.trafficType} onChange={v => upd(idx,"trafficType",v)} placeholder="Display, Native…" /> : <Cell value={r.trafficType} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[130px]">
                              {isE ? <GS value={r.stage} onChange={v => upd(idx,"stage",v)} options={STAGE_OPTS} />
                                : r.stage ? <span className={`badge ${stageColorOld[r.stage] ?? "badge-gray"}`}>{r.stage}</span> : <Cell value="" />}
                            </td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[110px]">
                              {isE ? <GS value={r.priority} onChange={v => upd(idx,"priority",v)} options={PRIORITIES} />
                                : r.priority ? <span className={`badge ${priBadge[r.priority] ?? "badge-gray"}`}>{r.priority}</span> : <Cell value="" />}
                            </td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[130px]">{isE ? <GI type="date" value={r.followUpDate} onChange={v => upd(idx,"followUpDate",v)} /> : <Cell value={r.followUpDate ? new Date(r.followUpDate).toLocaleDateString() : ""} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[130px]">{isE ? <GI type="date" value={r.lastContact} onChange={v => upd(idx,"lastContact",v)} /> : <Cell value={r.lastContact ? new Date(r.lastContact).toLocaleDateString() : ""} />}</td>
                            <td className="px-2 py-1 border-r border-gray-100 min-w-[200px]">{isE ? <GI value={r.notes} onChange={v => upd(idx,"notes",v)} placeholder="Notes…" /> : <Cell value={r.notes} />}</td>
                            <td className="px-3 py-1.5 text-gray-400 border-r border-gray-100 whitespace-nowrap min-w-[100px]">{r.addedBy || "—"}</td>
                            <td className="px-2 py-1.5 text-center min-w-[110px]">
                              {isE ? (
                                <div className="flex items-center justify-center gap-1">
                                  <button onClick={() => saveRow(idx)} disabled={saving} className="btn-primary btn-sm !py-0.5 !px-2 text-xs">Save</button>
                                  <button onClick={() => cancelEdit(idx)} className="btn-secondary btn-sm !py-0.5 !px-2 text-xs">Cancel</button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-center gap-1">
                                  <button onClick={() => { setEditingSet(prev => new Set(Array.from(prev).concat(idx))); setSnapshots(prev => ({ ...prev, [idx]: { ...rows[idx] } })); }} className="btn-secondary btn-sm !py-0.5 !px-2 text-xs">Edit</button>
                                  <button onClick={() => handleDelete(idx)} className="text-red-400 hover:text-red-600" title="Archive">
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <button onClick={outAddRow} className="btn-secondary btn-sm">+ Add Row</button>
                </div>
              </div>
            );
          })()}

          {/* ── Classic View — original simple outreach table ── */}
          {tab === "classic" && (() => {
            const CLASSIC_STAGES = ["Lead", "Contacted", "Interested", "Negotiating", "Onboarded", "Rejected"];
            const classicStageBadge: Record<string, string> = {
              Onboarded: "bg-green-100 text-green-700 border-green-300",
              Rejected:  "bg-red-100 text-red-700 border-red-300",
              Interested:"bg-blue-100 text-blue-700 border-blue-300",
              Negotiating:"bg-amber-100 text-amber-700 border-amber-300",
              Contacted: "bg-sky-100 text-sky-700 border-sky-300",
              Lead:      "bg-gray-100 text-gray-600 border-gray-300",
            };
            const priBadge: Record<string, string> = {
              High:   "bg-red-100 text-red-700",
              Medium: "bg-amber-100 text-amber-700",
              Low:    "bg-gray-100 text-gray-600",
            };

            const clsFiltered = rows.filter(r => {
              if (!r.id) return false;
              const q = clsSearch.toLowerCase();
              if (q && !r.companyName.toLowerCase().includes(q) && !r.contactName.toLowerCase().includes(q) && !r.emailId.toLowerCase().includes(q)) return false;
              if (clsStage && r.stage !== clsStage) return false;
              if (clsPri   && r.priority !== clsPri) return false;
              return true;
            });

            return (
              <div className="space-y-4">
                {/* Stage summary pills */}
                <div className="flex flex-wrap gap-2">
                  {CLASSIC_STAGES.map(s => {
                    const count = rows.filter(r => r.stage === s).length;
                    return (
                      <button key={s} onClick={() => setClsStage(clsStage === s ? "" : s)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all
                          ${classicStageBadge[s] ?? "bg-gray-100 text-gray-600 border-gray-300"}
                          ${clsStage === s ? "ring-2 ring-offset-1 ring-blue-400" : ""}`}>
                        {s} <span className="font-bold">{count}</span>
                      </button>
                    );
                  })}
                  {/* any other stages not in classic list */}
                  {ALL_STAGES.filter(s => !CLASSIC_STAGES.includes(s)).map(s => {
                    const count = rows.filter(r => r.stage === s).length;
                    if (!count) return null;
                    return (
                      <button key={s} onClick={() => setClsStage(clsStage === s ? "" : s)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all
                          ${STAGE_COLOR[s] ?? "bg-gray-100 text-gray-600 border-gray-300"}
                          ${clsStage === s ? "ring-2 ring-offset-1 ring-blue-400" : ""}`}>
                        {s} <span className="font-bold">{count}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Filters */}
                <div className="flex items-center gap-2 flex-wrap">
                  <input className="input w-56" placeholder="Search company / contact / email…"
                    value={clsSearch} onChange={e => setClsSearch(e.target.value)} />
                  <select className="select w-44" value={clsStage} onChange={e => setClsStage(e.target.value)}>
                    <option value="">All Stages</option>
                    {[...CLASSIC_STAGES, ...ALL_STAGES.filter(s => !CLASSIC_STAGES.includes(s))].map(s => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <select className="select w-28" value={clsPri} onChange={e => setClsPri(e.target.value)}>
                    <option value="">Priority</option>
                    {PRIORITIES.filter(Boolean).map(p => <option key={p}>{p}</option>)}
                  </select>
                  <span className="text-xs text-gray-400 ml-2">{clsFiltered.length} publishers</span>
                </div>

                {/* Table */}
                <div className="card overflow-x-auto">
                  <table className="w-full text-xs border-collapse" style={{ minWidth: "1100px" }}>
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-left">
                        {["#", "Company", "Contact", "Email", "Phone", "Stage", "Priority", "Follow-up", "Last Contact", "Notes", "Added By"].map(h => (
                          <th key={h} className="px-3 py-2.5 text-gray-500 font-medium border-r border-gray-200 whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {clsFiltered.length === 0 ? (
                        <tr><td colSpan={11} className="text-center py-10 text-gray-400">No results</td></tr>
                      ) : clsFiltered.map((r, di) => (
                        <tr key={r.id} className={`border-b border-gray-100 ${di % 2 === 0 ? "bg-white" : "bg-gray-50/40"} hover:bg-blue-50/20 transition-colors`}>
                          <td className="px-3 py-2 text-gray-300 border-r border-gray-100 font-mono text-[10px] whitespace-nowrap">{di + 1}</td>
                          <td className="px-3 py-2 font-medium text-gray-800 border-r border-gray-100 min-w-[160px]">
                            {r.companyName}
                            {r.city && <span className="ml-1.5 text-[10px] text-gray-400">📍{r.city}</span>}
                          </td>
                          <td className="px-3 py-2 text-gray-600 border-r border-gray-100 min-w-[130px]">{r.contactName || <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 text-gray-600 border-r border-gray-100 min-w-[170px]">
                            {r.emailId
                              ? <a href={`mailto:${r.emailId}`} className="text-blue-600 hover:underline">{r.emailId}</a>
                              : <span className="text-gray-300">—</span>}
                          </td>
                          <td className="px-3 py-2 text-gray-600 border-r border-gray-100 min-w-[120px]">{r.phoneNumber || <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 border-r border-gray-100 min-w-[130px]">
                            {r.stage
                              ? <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${classicStageBadge[r.stage] ?? STAGE_COLOR[r.stage] ?? "bg-gray-100 text-gray-600 border-gray-300"}`}>{r.stage}</span>
                              : <span className="text-gray-300">—</span>}
                          </td>
                          <td className="px-3 py-2 border-r border-gray-100 min-w-[90px]">
                            {r.priority
                              ? <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${priBadge[r.priority] ?? "bg-gray-100 text-gray-600"}`}>{r.priority}</span>
                              : <span className="text-gray-300">—</span>}
                          </td>
                          <td className="px-3 py-2 text-gray-600 border-r border-gray-100 min-w-[110px] whitespace-nowrap">
                            {r.followUpDate ? new Date(r.followUpDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" }) : <span className="text-gray-300">—</span>}
                          </td>
                          <td className="px-3 py-2 text-gray-600 border-r border-gray-100 min-w-[110px] whitespace-nowrap">
                            {r.lastContact ? new Date(r.lastContact).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" }) : <span className="text-gray-300">—</span>}
                          </td>
                          <td className="px-3 py-2 text-gray-600 border-r border-gray-100 min-w-[200px] max-w-[280px] truncate" title={r.notes}>{r.notes || <span className="text-gray-300">—</span>}</td>
                          <td className="px-3 py-2 text-gray-400 min-w-[100px]">{r.addedBy || <span className="text-gray-300">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {tab === "templates" && <TemplatesTab publishers={rows.filter(r => r.id)} />}
          {tab === "dashboard" && <DashboardTab publishers={rows.filter(r => r.id)} />}
        </>
      )}
    </div>
  );
}
