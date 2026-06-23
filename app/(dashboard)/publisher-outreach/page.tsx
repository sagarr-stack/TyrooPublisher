"use client";

import React, { useEffect, useState, useRef } from "react";
import Modal from "@/components/Modal";
import { exportToCSV } from "@/lib/export";

// ── Constants ──────────────────────────────────────────────────────────────

const PIPELINE_STAGES = [
  "To Contact", "Contacted", "Meeting Scheduled", "Negotiation", "Onboarded", "Paused",
] as const;
const ALL_STAGES   = [...PIPELINE_STAGES, "Rejected"] as const;
type Stage = typeof ALL_STAGES[number];

const CATEGORIES   = ["Cashback/Rewards", "Comparison", "Affiliate Networks", "Content/Blog", "Email/SMS", "Media Buyers", "Incentive"] as const;
const VERTICALS    = ["Finance", "Insurance", "E-commerce", "Gaming", "Education", "Health", "Travel", "Other"] as const;
const MODELS       = ["CPL", "CPS", "CPA", "RevShare"] as const;
const PRIORITIES   = ["High", "Medium", "Low"] as const;

const STAGE_COLOR: Record<string, string> = {
  "To Contact":       "bg-gray-100 text-gray-700 border-gray-300",
  "Contacted":        "bg-blue-100 text-blue-700 border-blue-300",
  "Meeting Scheduled":"bg-purple-100 text-purple-700 border-purple-300",
  "Negotiation":      "bg-amber-100 text-amber-700 border-amber-300",
  "Onboarded":        "bg-green-100 text-green-700 border-green-300",
  "Paused":           "bg-slate-100 text-slate-600 border-slate-300",
  "Rejected":         "bg-red-100 text-red-700 border-red-300",
};

const STAGE_HEADER_BG: Record<string, string> = {
  "To Contact":       "bg-gray-50 border-gray-200",
  "Contacted":        "bg-blue-50 border-blue-200",
  "Meeting Scheduled":"bg-purple-50 border-purple-200",
  "Negotiation":      "bg-amber-50 border-amber-200",
  "Onboarded":        "bg-green-50 border-green-200",
  "Paused":           "bg-slate-50 border-slate-200",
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
}

function blank(): Publisher {
  return {
    id: "", companyName: "", contactName: "", emailId: "", phoneNumber: "",
    website: "", vertical: "", trafficType: "", category: "", city: "",
    preferredModel: "", fitScore: null, stage: "To Contact", priority: "Medium",
    notes: "", followUpDate: "", lastContact: "",
    rbiAcknowledged: false, irdaiCompliant: false,
    fraudClauseSigned: false, leadQualitySlaAgreed: false, addedBy: "",
  };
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

Looking forward to hearing from you.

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

Looking forward to your response.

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

If you have questions at any point, feel free to reach me directly.

Welcome aboard!

Warm regards,
Sagar Radia
Publisher Partnerships | Tyroo Digital
sagar.r@tyroo.com`,
  },
];

function fillTemplate(body: string, pub: Publisher): string {
  return body
    .replace(/\{\{contactName\}\}/g, pub.contactName || "there")
    .replace(/\{\{companyName\}\}/g, pub.companyName || "your company")
    .replace(/\{\{city\}\}/g, pub.city || "your city");
}

// ── Publisher Form Modal ───────────────────────────────────────────────────

function PublisherForm({
  initial, onSave, onClose,
}: {
  initial: Publisher; onSave: (p: Publisher) => void; onClose: () => void;
}) {
  const [p, setP] = useState<Publisher>(initial);
  const [saving, setSaving] = useState(false);
  const f = (field: keyof Publisher, val: unknown) => setP(prev => ({ ...prev, [field]: val }));

  async function submit() {
    if (!p.companyName.trim()) { alert("Company name is required"); return; }
    setSaving(true);
    const payload = {
      companyName: p.companyName, contactName: p.contactName || null,
      emailId: p.emailId || null, phoneNumber: p.phoneNumber || null,
      website: p.website || null, vertical: p.vertical || null,
      trafficType: p.trafficType || null, category: p.category || null,
      city: p.city || null, preferredModel: p.preferredModel || null,
      fitScore: p.fitScore ?? null, stage: p.stage || null,
      priority: p.priority || null, notes: p.notes || null,
      followUpDate: p.followUpDate || null, lastContact: p.lastContact || null,
      rbiAcknowledged: p.rbiAcknowledged, irdaiCompliant: p.irdaiCompliant,
      fraudClauseSigned: p.fraudClauseSigned, leadQualitySlaAgreed: p.leadQualitySlaAgreed,
    };
    if (p.id) {
      const res = await fetch(`/api/publisher-outreach/${p.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const saved = await res.json();
      onSave({ ...p, ...saved });
    } else {
      const res = await fetch("/api/publisher-outreach", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const saved = await res.json();
      onSave({ ...p, id: saved.id, addedBy: saved.createdBy?.name || "" });
    }
    setSaving(false);
  }

  const inp = (label: string, field: keyof Publisher, placeholder?: string, type = "text") => (
    <div>
      <label className="label">{label}</label>
      <input type={type} className="input" placeholder={placeholder}
        value={String(p[field] ?? "")}
        onChange={e => f(field, e.target.value)} />
    </div>
  );

  const sel = (label: string, field: keyof Publisher, opts: readonly string[]) => (
    <div>
      <label className="label">{label}</label>
      <select className="select" value={String(p[field] ?? "")} onChange={e => f(field, e.target.value)}>
        <option value="">—</option>
        {opts.map(o => <option key={o}>{o}</option>)}
      </select>
    </div>
  );

  return (
    <Modal title={p.id ? `Edit — ${p.companyName}` : "Add Publisher"} onClose={onClose} maxWidth="max-w-3xl">
      <div className="modal-body grid grid-cols-2 gap-4">
        <div className="col-span-2 border-b pb-3 mb-1">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Company Details</p>
          <div className="grid grid-cols-2 gap-4">
            {inp("Company Name *", "companyName", "e.g. Policybazaar")}
            {inp("City", "city", "e.g. Gurugram")}
            {inp("Website", "website", "https://...")}
            {sel("Category", "category", CATEGORIES)}
            {sel("Vertical", "vertical", VERTICALS)}
            {sel("Preferred Model", "preferredModel", MODELS)}
          </div>
        </div>

        <div className="col-span-2 border-b pb-3 mb-1">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Contact</p>
          <div className="grid grid-cols-2 gap-4">
            {inp("Contact Person", "contactName", "Full name")}
            {inp("Phone", "phoneNumber", "+91 …")}
            {inp("Email", "emailId", "contact@company.com", "email")}
            <div>
              <label className="label">Traffic Type / Notes</label>
              <input className="input" placeholder="Display, Native, Email…"
                value={p.trafficType} onChange={e => f("trafficType", e.target.value)} />
            </div>
          </div>
        </div>

        <div className="col-span-2 border-b pb-3 mb-1">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Pipeline</p>
          <div className="grid grid-cols-3 gap-4">
            {sel("BD Stage", "stage", ALL_STAGES)}
            {sel("Priority", "priority", PRIORITIES)}
            <div>
              <label className="label">Fit Score (1–10)</label>
              <input type="number" min={1} max={10} className="input"
                value={p.fitScore ?? ""}
                onChange={e => f("fitScore", e.target.value ? Number(e.target.value) : null)} />
            </div>
            <div>
              <label className="label">Follow-up Date</label>
              <input type="date" className="input" value={p.followUpDate}
                onChange={e => f("followUpDate", e.target.value)} />
            </div>
            <div>
              <label className="label">Last Contact</label>
              <input type="date" className="input" value={p.lastContact}
                onChange={e => f("lastContact", e.target.value)} />
            </div>
          </div>
          <div className="mt-3">
            <label className="label">Notes</label>
            <textarea className="input min-h-[70px]" value={p.notes}
              onChange={e => f("notes", e.target.value)} placeholder="Any context, past discussions, specific requirements…" />
          </div>
        </div>

        <div className="col-span-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Compliance Checklist</p>
          <div className="grid grid-cols-2 gap-2">
            {([
              ["rbiAcknowledged",    "RBI Ad Norms Acknowledged"],
              ["irdaiCompliant",     "IRDAI Solicitation Compliance"],
              ["fraudClauseSigned",  "Fraud Clause Signed"],
              ["leadQualitySlaAgreed","Lead Quality SLA Agreed"],
            ] as [keyof Publisher, string][]).map(([field, label]) => (
              <label key={field} className="flex items-center gap-2.5 cursor-pointer group">
                <input type="checkbox" className="w-4 h-4 accent-blue-600 rounded"
                  checked={!!p[field]}
                  onChange={e => f(field, e.target.checked)} />
                <span className="text-sm text-gray-700 group-hover:text-gray-900">{label}</span>
                {p[field] && <span className="text-green-500 text-xs font-bold">✓</span>}
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="modal-footer">
        <button onClick={onClose} className="btn-secondary">Cancel</button>
        <button onClick={submit} disabled={saving} className="btn-primary">
          {saving ? "Saving…" : p.id ? "Update Publisher" : "Add Publisher"}
        </button>
      </div>
    </Modal>
  );
}

// ── Kanban Board ───────────────────────────────────────────────────────────

function KanbanBoard({
  publishers, onEdit, onStageChange,
}: {
  publishers: Publisher[];
  onEdit: (p: Publisher) => void;
  onStageChange: (id: string, stage: string) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);

  function onDragStart(e: React.DragEvent, id: string) {
    setDraggingId(id);
    e.dataTransfer.effectAllowed = "move";
  }

  function onDragOver(e: React.DragEvent, stage: string) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setOverStage(stage);
  }

  function onDrop(e: React.DragEvent, stage: string) {
    e.preventDefault();
    if (draggingId && draggingId !== stage) {
      onStageChange(draggingId, stage);
    }
    setDraggingId(null); setOverStage(null);
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-4" style={{ minHeight: "520px" }}>
      {PIPELINE_STAGES.map(stage => {
        const cards = publishers.filter(p => p.stage === stage);
        const isOver = overStage === stage;
        return (
          <div key={stage}
            className={`flex-shrink-0 w-60 rounded-xl border-2 transition-colors ${STAGE_HEADER_BG[stage]} ${isOver ? "border-blue-400 scale-[1.01]" : "border-transparent"}`}
            onDragOver={e => onDragOver(e, stage)}
            onDragLeave={() => setOverStage(null)}
            onDrop={e => onDrop(e, stage)}>
            {/* Column header */}
            <div className={`px-3 py-2.5 rounded-t-xl border-b ${STAGE_HEADER_BG[stage]}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wide">{stage}</span>
                <span className="text-xs font-bold bg-white rounded-full px-2 py-0.5 text-gray-600 shadow-sm">{cards.length}</span>
              </div>
            </div>
            {/* Cards */}
            <div className="p-2 space-y-2 min-h-[440px]">
              {cards.map(p => (
                <div key={p.id}
                  draggable
                  onDragStart={e => onDragStart(e, p.id)}
                  onDragEnd={() => { setDraggingId(null); setOverStage(null); }}
                  onClick={() => onEdit(p)}
                  className={`bg-white rounded-lg border border-gray-200 p-3 cursor-grab active:cursor-grabbing shadow-sm hover:shadow-md transition-all hover:border-blue-300 ${draggingId === p.id ? "opacity-40" : ""}`}>
                  <p className="text-sm font-semibold text-gray-800 leading-tight mb-1.5">{p.companyName}</p>
                  <div className="flex flex-wrap gap-1 mb-2">
                    {p.category && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-200 font-medium">
                        {p.category}
                      </span>
                    )}
                    {p.preferredModel && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-sky-50 text-sky-700 rounded-full border border-sky-200 font-medium">
                        {p.preferredModel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-gray-500">
                    <span>{p.contactName || "—"}</span>
                    <div className="flex items-center gap-1.5">
                      {p.priority && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${PRIORITY_COLOR[p.priority]}`}>
                          {p.priority}
                        </span>
                      )}
                      {p.fitScore !== null && (
                        <span className={`text-xs font-bold ${FIT_COLOR(p.fitScore)}`}>
                          {p.fitScore}/10
                        </span>
                      )}
                    </div>
                  </div>
                  {p.city && <p className="text-[10px] text-gray-400 mt-1">📍 {p.city}</p>}
                  {p.followUpDate && (
                    <p className="text-[10px] text-amber-600 mt-1 font-medium">
                      📅 {new Date(p.followUpDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                    </p>
                  )}
                  {/* Compliance indicator */}
                  {(p.rbiAcknowledged || p.irdaiCompliant || p.fraudClauseSigned || p.leadQualitySlaAgreed) && (
                    <div className="flex gap-0.5 mt-1.5">
                      {p.rbiAcknowledged    && <span title="RBI Acknowledged"  className="text-[10px] bg-green-100 text-green-600 px-1 rounded">RBI</span>}
                      {p.irdaiCompliant     && <span title="IRDAI Compliant"   className="text-[10px] bg-green-100 text-green-600 px-1 rounded">IRDAI</span>}
                      {p.fraudClauseSigned  && <span title="Fraud Clause"      className="text-[10px] bg-green-100 text-green-600 px-1 rounded">FC</span>}
                      {p.leadQualitySlaAgreed && <span title="Lead SLA"        className="text-[10px] bg-green-100 text-green-600 px-1 rounded">SLA</span>}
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

// ── Dashboard tab ──────────────────────────────────────────────────────────

function DashboardTab({ publishers }: { publishers: Publisher[] }) {
  const [cplRate, setCplRate] = useState(400);
  const [dailyLeads, setDailyLeads] = useState(50);
  const [approvalRate, setApprovalRate] = useState(65);
  const [fraudRate, setFraudRate] = useState(5);

  const total      = publishers.length;
  const onboarded  = publishers.filter(p => p.stage === "Onboarded").length;
  const inPipeline = publishers.filter(p => ["Contacted","Meeting Scheduled","Negotiation"].includes(p.stage)).length;
  const highPriority = publishers.filter(p => p.priority === "High").length;

  const netLeads    = dailyLeads * (approvalRate / 100) * (1 - fraudRate / 100);
  const monthlyRev  = Math.round(netLeads * 30 * cplRate);
  const pipelineVal = Math.round(inPipeline * dailyLeads * 0.4 * (approvalRate / 100) * (1 - fraudRate / 100) * 30 * cplRate);

  const stageCount: Record<string, number> = {};
  for (const p of publishers) stageCount[p.stage || "Unknown"] = (stageCount[p.stage || "Unknown"] ?? 0) + 1;

  const catCount: Record<string, number> = {};
  for (const p of publishers) if (p.category) catCount[p.category] = (catCount[p.category] ?? 0) + 1;

  const maxStageCount = Math.max(...Object.values(stageCount), 1);
  const maxCatCount   = Math.max(...Object.values(catCount), 1);

  return (
    <div className="space-y-5">
      {/* KPI cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: "Total Publishers", value: total,        color: "text-gray-800" },
          { label: "Onboarded",        value: onboarded,    color: "text-green-600" },
          { label: "In Pipeline",      value: inPipeline,   color: "text-blue-600" },
          { label: "High Priority",    value: highPriority, color: "text-red-500" },
        ].map(({ label, value, color }) => (
          <div key={label} className="card p-4">
            <p className="text-xs text-gray-500 mb-1">{label}</p>
            <p className={`text-3xl font-bold ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {/* CPL Calculator */}
      <div className="card p-5">
        <p className="text-sm font-semibold text-gray-800 mb-4">💰 Pipeline Value Calculator</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5">
          <div>
            <label className="label">CPL Rate (₹)</label>
            <input type="number" className="input" value={cplRate} onChange={e => setCplRate(+e.target.value)} />
          </div>
          <div>
            <label className="label">Daily Leads (per publisher)</label>
            <input type="number" className="input" value={dailyLeads} onChange={e => setDailyLeads(+e.target.value)} />
          </div>
          <div>
            <label className="label">Approval Rate (%)</label>
            <input type="number" className="input" min={0} max={100} value={approvalRate} onChange={e => setApprovalRate(+e.target.value)} />
          </div>
          <div>
            <label className="label">Fraud Rate (%)</label>
            <input type="number" className="input" min={0} max={100} value={fraudRate} onChange={e => setFraudRate(+e.target.value)} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
            <p className="text-xs text-green-600 font-medium mb-1">Onboarded Monthly Rev</p>
            <p className="text-2xl font-bold text-green-700">₹{(onboarded * monthlyRev / Math.max(onboarded,1)).toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-green-500 mt-0.5">{onboarded} publishers @ ₹{cplRate}/lead</p>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-center">
            <p className="text-xs text-blue-600 font-medium mb-1">Pipeline Potential</p>
            <p className="text-2xl font-bold text-blue-700">₹{pipelineVal.toLocaleString("en-IN")}</p>
            <p className="text-[10px] text-blue-500 mt-0.5">{inPipeline} publishers if onboarded</p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-center">
            <p className="text-xs text-amber-600 font-medium mb-1">Net Leads/Day</p>
            <p className="text-2xl font-bold text-amber-700">{Math.round(netLeads * onboarded)}</p>
            <p className="text-[10px] text-amber-500 mt-0.5">after {approvalRate}% approval, {fraudRate}% fraud filter</p>
          </div>
        </div>
      </div>

      {/* Stage distribution */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="card p-5">
          <p className="text-sm font-semibold text-gray-800 mb-4">Pipeline Stage Distribution</p>
          <div className="space-y-3">
            {ALL_STAGES.map(stage => {
              const n = stageCount[stage] ?? 0;
              const pct = Math.round((n / Math.max(total, 1)) * 100);
              const barColor = stage === "Onboarded" ? "bg-green-500" : stage === "Rejected" || stage === "Paused" ? "bg-gray-400" : "bg-blue-500";
              return (
                <div key={stage}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-gray-600 font-medium">{stage}</span>
                    <span className="text-gray-500">{n} <span className="text-gray-300">({pct}%)</span></span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${(n / maxStageCount) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card p-5">
          <p className="text-sm font-semibold text-gray-800 mb-4">By Publisher Category</p>
          {Object.keys(catCount).length === 0 ? (
            <p className="text-sm text-gray-400">No categories assigned yet</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(catCount).sort((a,b) => b[1]-a[1]).map(([cat, n]) => (
                <div key={cat}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-gray-600 font-medium">{cat}</span>
                    <span className="text-gray-500">{n}</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(n / maxCatCount) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Templates tab ──────────────────────────────────────────────────────────

function TemplatesTab({ publishers }: { publishers: Publisher[] }) {
  const [selectedPub, setSelectedPub] = useState<string>("");
  const [copied, setCopied] = useState<string | null>(null);

  const pub = publishers.find(p => p.id === selectedPub);

  function copy(text: string, id: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id); setTimeout(() => setCopied(null), 1800);
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <div className="w-72">
          <label className="label">Auto-fill from publisher</label>
          <select className="select" value={selectedPub} onChange={e => setSelectedPub(e.target.value)}>
            <option value="">Select publisher to auto-fill…</option>
            {publishers.filter(p => p.stage !== "Rejected").map(p => (
              <option key={p.id} value={p.id}>{p.companyName} {p.contactName ? `(${p.contactName})` : ""}</option>
            ))}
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

      <div className="space-y-4">
        {TEMPLATES.map(tpl => {
          const filledBody    = pub ? fillTemplate(tpl.body, pub) : tpl.body;
          const filledSubject = pub ? fillTemplate(tpl.subject, pub) : tpl.subject;
          return (
            <div key={tpl.id} className="card overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-200">
                <div>
                  <p className="text-sm font-semibold text-gray-800">{tpl.label}</p>
                  <p className="text-xs text-gray-500 mt-0.5">Subject: <span className="text-gray-700">{filledSubject}</span></p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => copy(`Subject: ${filledSubject}\n\n${filledBody}`, `${tpl.id}-all`)}
                    className="btn-secondary btn-sm flex items-center gap-1.5">
                    {copied === `${tpl.id}-all` ? "✓ Copied!" : "Copy Email"}
                  </button>
                  <button
                    onClick={() => copy(filledSubject, `${tpl.id}-sub`)}
                    className="btn-secondary btn-sm text-xs">
                    {copied === `${tpl.id}-sub` ? "✓" : "Subject only"}
                  </button>
                </div>
              </div>
              <pre className="p-4 text-sm text-gray-700 whitespace-pre-wrap font-sans leading-relaxed bg-white max-h-72 overflow-y-auto">
                {filledBody}
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Publishers table ───────────────────────────────────────────────────────

function PublishersTable({
  publishers, onEdit, onDelete,
}: {
  publishers: Publisher[];
  onEdit: (p: Publisher) => void;
  onDelete: (id: string) => void;
}) {
  const [search, setSearch]   = useState("");
  const [catF, setCatF]       = useState("");
  const [modelF, setModelF]   = useState("");
  const [priorityF, setPriorityF] = useState("");
  const [stageF, setStageF]   = useState("");
  const [cityF, setCityF]     = useState("");

  const filtered = publishers.filter(p => {
    const q = search.toLowerCase();
    if (q && !p.companyName.toLowerCase().includes(q) && !p.contactName.toLowerCase().includes(q)) return false;
    if (catF      && p.category !== catF) return false;
    if (modelF    && p.preferredModel !== modelF) return false;
    if (priorityF && p.priority !== priorityF) return false;
    if (stageF    && p.stage !== stageF) return false;
    if (cityF     && !p.city.toLowerCase().includes(cityF.toLowerCase())) return false;
    return true;
  });

  const cities = Array.from(new Set(publishers.map(p => p.city).filter(Boolean))).sort();

  function exportCSV() {
    exportToCSV(filtered.map(p => ({
      Company: p.companyName, Contact: p.contactName, Email: p.emailId,
      Phone: p.phoneNumber, Category: p.category, City: p.city,
      Model: p.preferredModel, Stage: p.stage, Priority: p.priority,
      FitScore: p.fitScore ?? "", Vertical: p.vertical, Website: p.website, Notes: p.notes,
      RBI: p.rbiAcknowledged ? "Yes" : "No", IRDAI: p.irdaiCompliant ? "Yes" : "No",
      FraudClause: p.fraudClauseSigned ? "Yes" : "No", LeadSLA: p.leadQualitySlaAgreed ? "Yes" : "No",
    })), "publisher_bd_pipeline");
  }

  return (
    <div className="space-y-3">
      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <input className="input w-52" placeholder="Search name / company…" value={search} onChange={e => setSearch(e.target.value)} />
        <select className="select w-40" value={stageF} onChange={e => setStageF(e.target.value)}>
          <option value="">All Stages</option>
          {ALL_STAGES.map(s => <option key={s}>{s}</option>)}
        </select>
        <select className="select w-44" value={catF} onChange={e => setCatF(e.target.value)}>
          <option value="">All Categories</option>
          {CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
        <select className="select w-32" value={modelF} onChange={e => setModelF(e.target.value)}>
          <option value="">All Models</option>
          {MODELS.map(m => <option key={m}>{m}</option>)}
        </select>
        <select className="select w-28" value={priorityF} onChange={e => setPriorityF(e.target.value)}>
          <option value="">Priority</option>
          {PRIORITIES.map(p => <option key={p}>{p}</option>)}
        </select>
        <select className="select w-40" value={cityF} onChange={e => setCityF(e.target.value)}>
          <option value="">All Cities</option>
          {cities.map(c => <option key={c}>{c}</option>)}
        </select>
        <div className="flex-1" />
        <button onClick={exportCSV} className="btn-secondary btn-sm flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
          </svg>
          Export CSV
        </button>
      </div>

      <p className="text-xs text-gray-400">{filtered.length} of {publishers.length} publishers</p>

      <div className="card overflow-x-auto">
        <table className="w-full text-xs border-collapse" style={{ minWidth: "1600px" }}>
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 text-left">
              {["Company","Category","City","Contact","Email","Phone","Model","Stage","Priority","Fit","Vertical","Compliance","Notes","Actions"].map(h => (
                <th key={h} className="px-3 py-2.5 text-gray-500 font-medium border-r border-gray-200 whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={14} className="text-center py-10 text-gray-400">No publishers match filters</td></tr>
            ) : filtered.map((p, i) => {
              const complianceCount = [p.rbiAcknowledged, p.irdaiCompliant, p.fraudClauseSigned, p.leadQualitySlaAgreed].filter(Boolean).length;
              return (
                <tr key={p.id} className={`border-b border-gray-100 ${i % 2 === 0 ? "bg-white" : "bg-gray-50/40"} hover:bg-blue-50/20`}>
                  <td className="px-3 py-2 font-medium text-gray-800 border-r border-gray-100 max-w-[160px]">
                    <p className="truncate">{p.companyName}</p>
                    {p.website && <a href={p.website} target="_blank" rel="noreferrer" className="text-blue-500 text-[10px] hover:underline truncate block">{p.website}</a>}
                  </td>
                  <td className="px-3 py-2 border-r border-gray-100">
                    {p.category ? <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-full border border-indigo-200">{p.category}</span> : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-3 py-2 text-gray-600 border-r border-gray-100 whitespace-nowrap">{p.city || "—"}</td>
                  <td className="px-3 py-2 text-gray-700 border-r border-gray-100 whitespace-nowrap">{p.contactName || "—"}</td>
                  <td className="px-3 py-2 border-r border-gray-100 max-w-[160px]"><span className="truncate block text-blue-600">{p.emailId || "—"}</span></td>
                  <td className="px-3 py-2 text-gray-600 border-r border-gray-100 whitespace-nowrap">{p.phoneNumber || "—"}</td>
                  <td className="px-3 py-2 border-r border-gray-100">
                    {p.preferredModel ? <span className="text-[10px] px-1.5 py-0.5 bg-sky-50 text-sky-700 rounded-full border border-sky-200">{p.preferredModel}</span> : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-3 py-2 border-r border-gray-100">
                    {p.stage ? <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${STAGE_COLOR[p.stage] ?? "bg-gray-100 text-gray-600 border-gray-300"}`}>{p.stage}</span> : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-3 py-2 border-r border-gray-100">
                    {p.priority ? <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${PRIORITY_COLOR[p.priority]}`}>{p.priority}</span> : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-3 py-2 text-center border-r border-gray-100">
                    {p.fitScore !== null ? <span className={`text-sm font-bold ${FIT_COLOR(p.fitScore)}`}>{p.fitScore}</span> : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-3 py-2 text-gray-500 border-r border-gray-100 whitespace-nowrap">{p.vertical || "—"}</td>
                  <td className="px-3 py-2 border-r border-gray-100">
                    <div className={`text-[10px] font-medium ${complianceCount === 4 ? "text-green-600" : complianceCount > 0 ? "text-amber-600" : "text-gray-300"}`}>
                      {complianceCount}/4
                    </div>
                  </td>
                  <td className="px-3 py-2 text-gray-500 border-r border-gray-100 max-w-[160px]"><span className="truncate block" title={p.notes}>{p.notes || "—"}</span></td>
                  <td className="px-3 py-2 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button onClick={() => onEdit(p)} className="btn-secondary btn-sm">Edit</button>
                      <button onClick={() => onDelete(p.id)} className="text-red-400 hover:text-red-600" title="Archive">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────

type Tab = "pipeline" | "publishers" | "templates" | "dashboard";

export default function PublisherBDPage() {
  const [publishers, setPublishers] = useState<Publisher[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("pipeline");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Publisher | null>(null);
  const migrated = useRef(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/publisher-outreach");
    const data = await res.json();
    const mapped: Publisher[] = (data as Record<string, unknown>[]).map(r => ({
      id:             String(r.id ?? ""),
      companyName:    String(r.companyName ?? ""),
      contactName:    String(r.contactName ?? ""),
      emailId:        String(r.emailId ?? ""),
      phoneNumber:    String(r.phoneNumber ?? ""),
      website:        String(r.website ?? ""),
      vertical:       String(r.vertical ?? ""),
      trafficType:    String(r.trafficType ?? ""),
      category:       String(r.category ?? ""),
      city:           String(r.city ?? ""),
      preferredModel: String(r.preferredModel ?? ""),
      fitScore:       r.fitScore != null ? Number(r.fitScore) : null,
      stage:          String(r.stage ?? ""),
      priority:       String(r.priority ?? ""),
      notes:          String(r.notes ?? ""),
      followUpDate:   r.followUpDate ? String(r.followUpDate).slice(0, 10) : "",
      lastContact:    r.lastContact  ? String(r.lastContact).slice(0, 10) : "",
      rbiAcknowledged:     Boolean(r.rbiAcknowledged),
      irdaiCompliant:      Boolean(r.irdaiCompliant),
      fraudClauseSigned:   Boolean(r.fraudClauseSigned),
      leadQualitySlaAgreed:Boolean(r.leadQualitySlaAgreed),
      addedBy: (r.createdBy as { name?: string } | null)?.name ?? "",
    }));
    setPublishers(mapped);
    setLoading(false);
  }

  // Run stage migration once on first load
  useEffect(() => {
    if (!migrated.current) {
      migrated.current = true;
      fetch("/api/publisher-outreach/migrate-stages", { method: "POST" })
        .then(() => load())
        .catch(() => load());
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function openAdd() { setEditing(blank()); setShowForm(true); }
  function openEdit(p: Publisher) { setEditing({ ...p }); setShowForm(true); }

  function handleSaved(saved: Publisher) {
    setPublishers(prev => {
      const idx = prev.findIndex(p => p.id === saved.id);
      if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next; }
      return [saved, ...prev];
    });
    setShowForm(false);
  }

  async function handleDelete(id: string) {
    if (!confirm("Archive this publisher?")) return;
    await fetch(`/api/publisher-outreach/${id}`, { method: "DELETE" });
    setPublishers(prev => prev.filter(p => p.id !== id));
  }

  async function handleStageChange(id: string, stage: string) {
    setPublishers(prev => prev.map(p => p.id === id ? { ...p, stage } : p));
    await fetch(`/api/publisher-outreach/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage }),
    });
  }

  const total      = publishers.length;
  const onboarded  = publishers.filter(p => p.stage === "Onboarded").length;
  const inPipeline = publishers.filter(p => ["Contacted","Meeting Scheduled","Negotiation"].includes(p.stage)).length;

  const TABS: { id: Tab; label: string; icon: string }[] = [
    { id: "pipeline",   label: "Pipeline",   icon: "🗂" },
    { id: "publishers", label: "Publishers", icon: "🏢" },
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
        <button onClick={openAdd} className="btn-primary btn-sm flex items-center gap-1.5">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4"/>
          </svg>
          Add Publisher
        </button>
      </div>

      {/* Stage count pills */}
      <div className="flex flex-wrap gap-2">
        {ALL_STAGES.map(s => {
          const n = publishers.filter(p => p.stage === s).length;
          return (
            <div key={s} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${STAGE_COLOR[s] ?? "bg-gray-100 text-gray-600 border-gray-300"}`}>
              <span>{s}</span>
              <span className="font-bold">{n}</span>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors
              ${tab === t.id ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-700"}`}>
            <span>{t.icon}</span> {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card text-center py-14 text-sm text-gray-400">Loading publishers…</div>
      ) : (
        <>
          {tab === "pipeline" && (
            <KanbanBoard publishers={publishers} onEdit={openEdit} onStageChange={handleStageChange} />
          )}
          {tab === "publishers" && (
            <PublishersTable publishers={publishers} onEdit={openEdit} onDelete={handleDelete} />
          )}
          {tab === "templates" && (
            <TemplatesTab publishers={publishers} />
          )}
          {tab === "dashboard" && (
            <DashboardTab publishers={publishers} />
          )}
        </>
      )}

      {showForm && editing && (
        <PublisherForm initial={editing} onSave={handleSaved} onClose={() => setShowForm(false)} />
      )}
    </div>
  );
}
