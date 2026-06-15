"use client";

import { useEffect, useState } from "react";
import EmailModal from "@/components/EmailModal";
import PublisherPickerModal, { PickablePublisher } from "@/components/PublisherPickerModal";
import { buildBulkOutreachEmail } from "@/lib/emailTemplates";

interface PublisherData {
  id: string;
  companyName: string;
  emailId: string;
  phoneNumber: string | null;
  publisherContactName?: string;
}

interface BriefData {
  id: string;
  campaign: string;
  emailSubject: string | null;
}

interface OutreachRecord {
  id: string;
  publisherId: string;
  briefStage: string;
  date: string | null;
  emailReachout: boolean;
  emailStatus: string | null;
  emailSuccess: boolean | null;
  callReachout: boolean | null;
  callStatus: string | null;
  callSuccess: boolean | null;
  comments: string | null;
  notConnectedReason: string | null;
  rejectedReason: string | null;
}

interface OutreachRow {
  publisherId: string;
  publisherName: string;
  publisherEmail: string;
  publisherPhone: string;
  publisherContactName: string;
  existingId: string | null;
  dirty: boolean;
  briefStage: string;
  date: string;
  emailReachout: string;
  emailStatus: string;
  emailSuccess: string;
  callReachout: string;
  callStatus: string;
  callSuccess: string;
  comments: string;
  notConnectedReason: string;
  rejectedReason: string;
}

const STAGE_OPTS = [
  { label: "Check", value: "Check" },
  { label: "Execution", value: "Execution" },
  { label: "Followup", value: "Followup" },
];

const YN_OPTS = [
  { label: "—", value: "" },
  { label: "Yes", value: "true" },
  { label: "No", value: "false" },
];

const YN_BOOL_OPTS = [
  { label: "Yes", value: "true" },
  { label: "No", value: "false" },
];

function GridSelect({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { label: string; value: string }[] }) {
  return (
    <select
      className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5 cursor-pointer"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function GridInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  );
}

export default function BriefsOutreachPage() {
  const [briefs, setBriefs] = useState<BriefData[]>([]);
  const [selectedBriefId, setSelectedBriefId] = useState("");
  const [outreachRows, setOutreachRows] = useState<OutreachRow[]>([]);
  const [gridLoading, setGridLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  const [emailRow, setEmailRow] = useState<OutreachRow | null>(null);
  const [showBulkEmail, setShowBulkEmail] = useState(false);
  const [showPublisherPicker, setShowPublisherPicker] = useState(false);
  const [emailTargets, setEmailTargets] = useState<PickablePublisher[]>([]);

  useEffect(() => {
    fetch("/api/briefs").then((r) => r.json()).then(setBriefs);
  }, []);

  useEffect(() => {
    if (!selectedBriefId) { setOutreachRows([]); return; }
    loadForBrief(selectedBriefId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBriefId]);

  async function loadForBrief(briefId: string) {
    setGridLoading(true);
    const [pubRes, outRes] = await Promise.all([
      fetch("/api/publishers"),
      fetch(`/api/briefs-outreach?briefId=${briefId}`),
    ]);
    const pubs: PublisherData[] = await pubRes.json();
    const outRecords: OutreachRecord[] = await outRes.json();

    const outMap = new Map(outRecords.map((o) => [o.publisherId, o]));

    const rows: OutreachRow[] = pubs.map((p) => {
      const ex = outMap.get(p.id);
      return {
        publisherId: p.id,
        publisherName: p.companyName,
        publisherEmail: p.emailId || "",
        publisherPhone: p.phoneNumber || "",
        publisherContactName: p.publisherContactName || "",
        existingId: ex?.id || null,
        dirty: false,
        briefStage: ex?.briefStage || "Check",
        date: ex?.date ? ex.date.slice(0, 10) : "",
        emailReachout: ex ? (ex.emailReachout ? "true" : "false") : "true",
        emailStatus: ex?.emailStatus || "",
        emailSuccess: ex?.emailSuccess == null ? "" : ex.emailSuccess ? "true" : "false",
        callReachout: ex?.callReachout == null ? "" : ex.callReachout ? "true" : "false",
        callStatus: ex?.callStatus || "",
        callSuccess: ex?.callSuccess == null ? "" : ex.callSuccess ? "true" : "false",
        comments: ex?.comments || "",
        notConnectedReason: ex?.notConnectedReason || "",
        rejectedReason: ex?.rejectedReason || "",
      };
    });

    setOutreachRows(rows);
    setGridLoading(false);
  }

  function updateRow(idx: number, field: keyof OutreachRow, value: string) {
    setOutreachRows((prev) =>
      prev.map((r, i) => i === idx ? { ...r, [field]: value, dirty: true } : r)
    );
  }

  async function handleSaveAll() {
    const dirty = outreachRows.filter((r) => r.dirty);
    if (!dirty.length) return;
    setSaving(true);
    setSavedCount(0);

    const updated = [...outreachRows];

    for (const row of dirty) {
      const idx = outreachRows.findIndex((r) => r.publisherId === row.publisherId);
      const payload = {
        briefId: selectedBriefId,
        publisherId: row.publisherId,
        briefStage: row.briefStage,
        date: row.date || null,
        emailReachout: row.emailReachout === "true",
        emailStatus: row.emailStatus || null,
        emailSuccess: row.emailSuccess === "true" ? true : row.emailSuccess === "false" ? false : null,
        callReachout: row.callReachout === "true" ? true : row.callReachout === "false" ? false : null,
        callStatus: row.callStatus || null,
        callSuccess: row.callSuccess === "true" ? true : row.callSuccess === "false" ? false : null,
        comments: row.comments || null,
        notConnectedReason: row.notConnectedReason || null,
        rejectedReason: row.rejectedReason || null,
      };

      if (row.existingId) {
        await fetch(`/api/briefs-outreach/${row.existingId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        updated[idx] = { ...row, dirty: false };
      } else {
        const res = await fetch("/api/briefs-outreach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const created = await res.json();
        updated[idx] = { ...row, existingId: created.id, dirty: false };
      }
    }

    setOutreachRows(updated);
    setSaving(false);
    setSavedCount(dirty.length);
    setTimeout(() => setSavedCount(0), 3000);
  }

  async function sendBulkEmail(opts: { to: string; cc: string; bcc: string; subject: string; body: string }) {
    const res = await fetch("/api/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...opts, type: "bulk_brief_outreach" }),
    });
    if (!res.ok) throw new Error("Failed to send email");
  }

  const selectedBrief = briefs.find((b) => b.id === selectedBriefId);
  const dirtyCount = outreachRows.filter((r) => r.dirty).length;
  const withDataCount = outreachRows.filter((r) => r.existingId !== null).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Briefs Outreach Tracker</h1>
          <p className="text-sm text-gray-500 mt-0.5">Select a brief to view and manage publisher outreach</p>
        </div>
      </div>

      {/* Brief Selector */}
      <div className="card p-4 flex items-end gap-4">
        <div className="flex-1 max-w-sm">
          <label className="label mb-1">Brief / Campaign</label>
          <select
            className="select"
            value={selectedBriefId}
            onChange={(e) => setSelectedBriefId(e.target.value)}
          >
            <option value="">— Select a brief —</option>
            {briefs.map((b) => (
              <option key={b.id} value={b.id}>{b.campaign}</option>
            ))}
          </select>
        </div>
        {selectedBriefId && !gridLoading && (
          <p className="text-sm text-gray-500 pb-0.5">
            {outreachRows.length} publishers &nbsp;·&nbsp; {withDataCount} with records
          </p>
        )}
      </div>

      {/* Grid */}
      {selectedBriefId && (
        <div className="space-y-2">
          {/* Toolbar */}
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-700 font-medium">
              {selectedBrief?.campaign}
              {dirtyCount > 0 && (
                <span className="ml-2 text-xs text-amber-600 font-normal">{dirtyCount} unsaved change{dirtyCount !== 1 ? "s" : ""}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const pickable = outreachRows
                    .filter((r) => r.publisherEmail)
                    .map((r) => ({ id: r.publisherId, companyName: r.publisherName, emailId: r.publisherEmail, publisherContactName: r.publisherContactName || undefined }));
                  setEmailTargets(pickable);
                  setShowPublisherPicker(true);
                }}
                className="btn-secondary btn-sm"
              >
                Bulk Email
              </button>
              <button
                onClick={handleSaveAll}
                disabled={saving || dirtyCount === 0}
                className="btn-primary btn-sm"
              >
                {saving
                  ? "Saving…"
                  : savedCount > 0
                  ? `Saved ${savedCount} ✓`
                  : `Save All${dirtyCount > 0 ? ` (${dirtyCount})` : ""}`}
              </button>
            </div>
          </div>

          {/* Excel table */}
          <div className="card overflow-x-auto">
            {gridLoading ? (
              <div className="text-center py-10 text-sm text-gray-400">Loading publishers…</div>
            ) : (
              <table className="w-full text-xs border-collapse" style={{ minWidth: "2300px" }}>
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="sticky left-0 bg-gray-50 z-10 w-8 text-center px-2 py-2 text-gray-500 font-medium border-r border-gray-200">#</th>
                    <th className="sticky left-8 bg-gray-50 z-10 min-w-[160px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Publisher</th>
                    <th className="min-w-[170px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Email</th>
                    <th className="min-w-[120px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Phone</th>
                    <th className="min-w-[110px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Stage</th>
                    <th className="min-w-[130px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Date</th>
                    <th className="min-w-[95px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Email Reach</th>
                    <th className="min-w-[150px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Email Status</th>
                    <th className="min-w-[95px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Email ✓</th>
                    <th className="min-w-[95px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Call Reach</th>
                    <th className="min-w-[150px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Call Status</th>
                    <th className="min-w-[95px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Call ✓</th>
                    <th className="min-w-[160px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Comments</th>
                    <th className="min-w-[140px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Not Connected</th>
                    <th className="min-w-[140px] text-left px-3 py-2 text-gray-500 font-medium border-r border-gray-200">Rejected Reason</th>
                    <th className="min-w-[60px] text-center px-2 py-2 text-gray-500 font-medium">Email</th>
                  </tr>
                </thead>
                <tbody>
                  {outreachRows.length === 0 ? (
                    <tr>
                      <td colSpan={16} className="text-center py-10 text-gray-400">No publishers in the database</td>
                    </tr>
                  ) : (
                    outreachRows.map((row, idx) => (
                      <tr
                        key={row.publisherId}
                        className={`border-b border-gray-100 ${
                          row.dirty
                            ? "bg-amber-50"
                            : idx % 2 === 0
                            ? "bg-white"
                            : "bg-gray-50/40"
                        } hover:bg-blue-50/30`}
                      >
                        <td className="sticky left-0 bg-inherit z-10 text-center px-2 py-1.5 text-gray-400 font-mono border-r border-gray-100">{idx + 1}</td>
                        <td className="sticky left-8 bg-inherit z-10 px-3 py-1.5 font-medium text-gray-900 whitespace-nowrap border-r border-gray-100">{row.publisherName}</td>
                        <td className="px-3 py-1.5 text-gray-500 border-r border-gray-100">{row.publisherEmail || "—"}</td>
                        <td className="px-3 py-1.5 text-gray-500 border-r border-gray-100">{row.publisherPhone || "—"}</td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridSelect value={row.briefStage} onChange={(v) => updateRow(idx, "briefStage", v)} options={STAGE_OPTS} />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <input
                            type="date"
                            className="w-full text-xs border-0 bg-transparent focus:ring-1 focus:ring-blue-300 rounded px-1 py-0.5"
                            value={row.date}
                            onChange={(e) => updateRow(idx, "date", e.target.value)}
                          />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridSelect value={row.emailReachout} onChange={(v) => updateRow(idx, "emailReachout", v)} options={YN_BOOL_OPTS} />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridInput value={row.emailStatus} onChange={(v) => updateRow(idx, "emailStatus", v)} placeholder="Status / notes" />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridSelect value={row.emailSuccess} onChange={(v) => updateRow(idx, "emailSuccess", v)} options={YN_OPTS} />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridSelect value={row.callReachout} onChange={(v) => updateRow(idx, "callReachout", v)} options={YN_OPTS} />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridInput value={row.callStatus} onChange={(v) => updateRow(idx, "callStatus", v)} placeholder="Status / notes" />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridSelect value={row.callSuccess} onChange={(v) => updateRow(idx, "callSuccess", v)} options={YN_OPTS} />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridInput value={row.comments} onChange={(v) => updateRow(idx, "comments", v)} />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridInput value={row.notConnectedReason} onChange={(v) => updateRow(idx, "notConnectedReason", v)} />
                        </td>
                        <td className="px-2 py-1 border-r border-gray-100">
                          <GridInput value={row.rejectedReason} onChange={(v) => updateRow(idx, "rejectedReason", v)} />
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          {row.publisherEmail ? (
                            <button
                              onClick={() => setEmailRow(row)}
                              title={`Email ${row.publisherName}`}
                              className="text-blue-500 hover:text-blue-700 transition-colors"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                              </svg>
                            </button>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!selectedBriefId && (
        <div className="card p-14 text-center">
          <svg className="w-12 h-12 mx-auto mb-3 text-gray-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <p className="text-sm text-gray-400">Select a brief above to view and edit publisher outreach</p>
        </div>
      )}

      {/* Individual email */}
      {emailRow && selectedBrief && (
        <EmailModal
          title={`Email – ${emailRow.publisherName}`}
          to={emailRow.publisherEmail}
          cc=""
          bcc=""
          subject={`${selectedBrief.emailSubject || "Publisher Brief"} | ${selectedBrief.campaign} | Tyroo x ${emailRow.publisherName}`}
          body=""
          publisherFields={[{ label: emailRow.publisherName, value: emailRow.publisherName }]}
          onSend={async (opts) => {
            const res = await fetch("/api/email/send", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...opts, type: "brief_outreach", relatedId: selectedBriefId }),
            });
            if (!res.ok) throw new Error("Failed to send email");
          }}
          onClose={() => setEmailRow(null)}
        />
      )}

      {/* Publisher picker for bulk email */}
      {showPublisherPicker && (
        <PublisherPickerModal
          publishers={emailTargets}
          title={`Publishers – ${selectedBrief?.campaign}`}
          onConfirm={(selected) => {
            setEmailTargets(selected);
            setShowPublisherPicker(false);
            setShowBulkEmail(true);
          }}
          onClose={() => setShowPublisherPicker(false)}
        />
      )}

      {/* Bulk email */}
      {showBulkEmail && selectedBrief && (
        <EmailModal
          title={`Bulk Email – ${selectedBrief.campaign} (${emailTargets.length} publisher${emailTargets.length !== 1 ? "s" : ""})`}
          to="sagar.r@tyroo.com"
          cc="Mayur.g@tyroo.com"
          bcc={emailTargets.map((p) => p.emailId).join(", ")}
          subject={`${selectedBrief.emailSubject || "Publisher Brief"} | ${selectedBrief.campaign} | ${emailTargets.length === 1 ? `Tyroo x ${emailTargets[0].companyName}` : "Tyroo Digital"}`}
          body={buildBulkOutreachEmail({ senderName: "Tyroo Team", subject: selectedBrief.campaign })}
          mergeRecipients={emailTargets}
          onSend={sendBulkEmail}
          onClose={() => setShowBulkEmail(false)}
        />
      )}
    </div>
  );
}
