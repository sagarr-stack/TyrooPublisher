"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import Modal from "./Modal";
import { wrapInBrandedHtml } from "@/lib/emailTemplates";
import type { PickablePublisher } from "./PublisherPickerModal";

interface EmailContact {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  designation?: string;
  department?: string;
  linkedin?: string;
  isDefault: boolean;
}

interface EmailTemplate {
  id: string;
  name: string;
  category?: string;
  subject: string;
  body: string;
  isDefault: boolean;
}

interface PublisherField {
  label: string;
  value: string;
}

interface EmailModalProps {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  onSend: (opts: { to: string; cc: string; bcc: string; subject: string; body: string }) => Promise<void>;
  onClose: () => void;
  title?: string;
  publisherFields?: PublisherField[];
  /** When present, enables mail-merge mode for bulk personalized sends */
  mergeRecipients?: PickablePublisher[];
}

const BRAND_HEADER = new Set(["tyroo digital", "publisher partnership team"]);

function htmlToText(html: string): string {
  if (!html.includes("<")) return html.trim();

  const raw = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<hr\s*[^>]*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|section|article|header|footer)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

  const lines = raw.split("\n").map((l) => l.trim());
  const out: string[] = [];
  for (const line of lines) {
    if (line === "" && (out.length === 0 || out[out.length - 1] === "")) continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

function stripBrandingHeader(text: string): string {
  const lines = text.split("\n");
  let i = 0;
  while (i < lines.length) {
    const lower = lines[i].trim().toLowerCase();
    if (lower === "" || BRAND_HEADER.has(lower)) { i++; } else { break; }
  }
  return lines.slice(i).join("\n");
}

const MARKER_DEAR = "{{DEAR_NAME}}";
const MARKER_SIG_NAME = "{{SIGNATORY_NAME}}";
const MARKER_SIG_TITLE = "{{SIGNATORY_TITLE}}";
const MARKER_CLOSE = "{{COMPLIMENTARY_CLOSE}}";
const MARKER_SIGNATURE = "{{SIGNATURE}}";

const CLOSE_OPTIONS = [
  "Warm regards", "Best regards", "Kind regards",
  "Thanks & regards", "Sincerely", "Yours truly",
  "With appreciation", "Regards",
];

function resolveMarkers(
  text: string,
  dearName: string,
  sigName: string,
  sigTitle: string,
  closeVal: string,
  sigBlock: string,
) {
  return text
    .replace(/\{\{DEAR_NAME\}\}/g, dearName || "Publisher Partner")
    .replace(/\{\{SIGNATORY_NAME\}\}/g, sigName || "Tyroo Team")
    .replace(/\{\{SIGNATORY_TITLE\}\}/g, sigTitle || "Publisher Partnerships")
    .replace(/\{\{COMPLIMENTARY_CLOSE\}\}/g, closeVal || "Warm regards")
    .replace(/\{\{SIGNATURE\}\}/g, sigBlock || `${sigName || "Tyroo Team"}\n${sigTitle || "Publisher Partnerships"}`);
}

export default function EmailModal({
  to,
  cc = "",
  bcc = "",
  subject,
  body,
  onSend,
  onClose,
  title = "Send Email",
  publisherFields = [],
  mergeRecipients,
}: EmailModalProps) {
  const initialText = stripBrandingHeader(htmlToText(body));
  const [form, setForm] = useState({ to, cc, bcc, subject, body: wrapInBrandedHtml(initialText) });
  const [editableText, setEditableText] = useState(initialText);
  const [sending, setSending] = useState(false);
  const [sendProgress, setSendProgress] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  const { data: session } = useSession();

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [contacts, setContacts] = useState<EmailContact[]>([]);
  const [userProfile, setUserProfile] = useState<{ name: string; designation?: string; phone?: string; linkedin?: string } | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [dearName, setDearName] = useState("");
  const [dearCustom, setDearCustom] = useState("");
  const [closeValue, setCloseValue] = useState("Warm regards");
  const [closeCustom, setCloseCustom] = useState("");
  const [sigContactId, setSigContactId] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function insertAtCursor(token: string) {
    const ta = textareaRef.current;
    if (!ta) { handleTextChange(editableText + token); return; }
    const start = ta.selectionStart ?? editableText.length;
    const end = ta.selectionEnd ?? editableText.length;
    const newText = editableText.slice(0, start) + token + editableText.slice(end);
    handleTextChange(newText);
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  }

  useEffect(() => {
    fetch("/api/email-templates").then((r) => r.json()).then((d) => {
      if (Array.isArray(d)) setTemplates(d);
    }).catch(() => {});
    fetch("/api/email-contacts").then((r) => r.json()).then((d) => {
      if (Array.isArray(d)) {
        setContacts(d);
        const def = d.find((c: EmailContact) => c.isDefault);
        if (def) setSigContactId(def.id);
      }
    }).catch(() => {});
    fetch("/api/users/me").then((r) => r.json()).then((d) => {
      if (d?.name) setUserProfile(d);
    }).catch(() => {});
  }, []);

  const sigContact: EmailContact | null =
    sigContactId === "__logged__"
      ? null
      : sigContactId
        ? (contacts.find((c) => c.id === sigContactId) || null)
        : (contacts.find((c) => c.isDefault) || contacts[0] || null);

  const sigLines: string[] = sigContactId === "__logged__"
    ? [
        userProfile?.name || session?.user?.name || "",
        userProfile?.designation,
        userProfile?.phone,
        userProfile?.linkedin,
      ].filter(Boolean) as string[]
    : [
        sigContact?.fullName,
        sigContact?.designation,
        sigContact?.phone,
        sigContact?.linkedin,
      ].filter(Boolean) as string[];

  const sigBlock = sigLines.join("\n") || `${session?.user?.name || "Tyroo Team"}\nPublisher Partnerships`;

  const hasSigMarker =
    editableText.includes(MARKER_SIG_NAME) ||
    editableText.includes(MARKER_SIG_TITLE) ||
    editableText.includes(MARKER_SIGNATURE);

  const hasMarkers =
    editableText.includes(MARKER_DEAR) ||
    editableText.includes(MARKER_CLOSE) ||
    editableText.includes(MARKER_SIGNATURE) ||
    editableText.includes(MARKER_SIG_NAME) ||
    editableText.includes(MARKER_SIG_TITLE);

  // Mail merge: active when mergeRecipients present and a per-recipient salutation field is chosen
  const hasMergeRecipients = mergeRecipients && mergeRecipients.length > 0;
  const isMergeField = dearName === "__company__" || dearName === "__contact__";
  const isMergeMode = hasMergeRecipients && isMergeField && editableText.includes(MARKER_DEAR);

  function getDearForRecipient(r: PickablePublisher): string {
    if (dearName === "__company__") return r.companyName;
    if (dearName === "__contact__") return r.publisherContactName || r.companyName;
    return effectiveDear;
  }

  const effectiveDear = dearName === "__custom__" ? dearCustom
    : (isMergeField ? (mergeRecipients?.[0] ? getDearForRecipient(mergeRecipients[0]) : "") : dearName);
  const effectiveClose = closeValue === "__custom__" ? closeCustom : closeValue;

  const resolvedText = resolveMarkers(
    editableText,
    effectiveDear,
    sigLines[0] || "",
    sigLines[1] || "",
    effectiveClose,
    sigBlock,
  );
  const resolvedHtml = wrapInBrandedHtml(resolvedText);

  function update(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function applyTemplate(tmplId: string) {
    setSelectedTemplateId(tmplId);
    const tmpl = templates.find((t) => t.id === tmplId);
    if (!tmpl) return;
    const text = stripBrandingHeader(htmlToText(tmpl.body)) || tmpl.body;
    setEditableText(text);
    setForm((f) => ({ ...f, subject: tmpl.subject, body: wrapInBrandedHtml(text) }));
  }

  function handleTextChange(text: string) {
    setEditableText(text);
    setForm((f) => ({ ...f, body: wrapInBrandedHtml(text) }));
  }

  async function handleSend() {
    setSending(true);
    setSendProgress("");
    setError("");
    try {
      if (isMergeMode && mergeRecipients) {
        // Mail merge: send individual email per recipient with personalized salutation
        for (let i = 0; i < mergeRecipients.length; i++) {
          const r = mergeRecipients[i];
          setSendProgress(`Sending ${i + 1} of ${mergeRecipients.length}…`);
          const recipientDear = getDearForRecipient(r);
          const personalizedText = resolveMarkers(
            editableText,
            recipientDear,
            sigLines[0] || "",
            sigLines[1] || "",
            effectiveClose,
            sigBlock,
          );
          const finalBody = wrapInBrandedHtml(personalizedText);
          await onSend({ to: r.emailId, cc: form.cc, bcc: "", subject: form.subject, body: finalBody });
        }
      } else {
        const finalBody = hasMarkers ? resolvedHtml : form.body;
        await onSend({ ...form, body: finalBody });
      }
      setSent(true);
      setTimeout(onClose, 1500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to send email");
    } finally {
      setSending(false);
      setSendProgress("");
    }
  }

  const previewHtml = hasMarkers ? resolvedHtml : form.body;

  function buildMailtoUrl() {
    const plainBody = hasMarkers ? resolvedText : editableText;
    const parts: string[] = [];
    if (form.cc) parts.push(`cc=${encodeURIComponent(form.cc)}`);
    if (form.bcc) parts.push(`bcc=${encodeURIComponent(form.bcc)}`);
    parts.push(`subject=${encodeURIComponent(form.subject)}`);
    parts.push(`body=${encodeURIComponent(plainBody)}`);
    return `mailto:${form.to}?${parts.join("&")}`;
  }

  // Sample preview label for merge mode
  const mergePreviewLabel = isMergeMode && mergeRecipients?.[0]
    ? getDearForRecipient(mergeRecipients[0])
    : null;

  return (
    <Modal title={title} onClose={onClose} maxWidth="max-w-3xl">
      <div className="modal-body space-y-4">
        {sent ? (
          <div className="flex flex-col items-center justify-center py-8 gap-3">
            <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center">
              <svg className="w-7 h-7 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-green-700 font-medium">
              {isMergeMode ? `${mergeRecipients?.length} emails sent successfully!` : "Email sent successfully!"}
            </p>
          </div>
        ) : (
          <>
            {error && (
              <div className="bg-red-50 border border-red-200 px-4 py-3 rounded-lg text-sm space-y-2">
                <p className="text-red-700">{error}</p>
                <div className="border-t border-red-200 pt-2">
                  <p className="text-red-600 text-xs mb-2">SMTP may not be configured. Use this fallback to send from your email client instead:</p>
                  <a
                    href={buildMailtoUrl()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-md hover:bg-blue-100"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                    Open in your email client (mailto)
                  </a>
                  <p className="text-gray-400 text-xs mt-1.5">This opens your mail app with the email pre-filled. To fix sending, go to <a href="/email-setup" className="text-blue-600 hover:underline">Email Setup</a> → SMTP Status.</p>
                </div>
              </div>
            )}

            {/* Mail merge banner */}
            {hasMergeRecipients && (
              <div className={`rounded-lg px-3 py-2.5 text-xs flex items-start gap-2 ${isMergeMode ? "bg-indigo-50 border border-indigo-200 text-indigo-700" : "bg-gray-50 border border-gray-200 text-gray-600"}`}>
                <svg className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <div>
                  {isMergeMode ? (
                    <>
                      <span className="font-semibold">Mail Merge active — </span>
                      {mergeRecipients!.length} individual emails will be sent, each personalized with the recipient&apos;s name.
                      {mergePreviewLabel && (
                        <span className="ml-1 text-indigo-500">Preview shows: &quot;{mergePreviewLabel}&quot;</span>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="font-semibold">{mergeRecipients!.length} recipients selected.</span>
                      {" "}Select &quot;Company Name&quot; or &quot;Contact Name&quot; as Salutation below to enable Mail Merge (sends individual personalized emails).
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Template picker */}
            {templates.length > 0 && (
              <div>
                <label className="label">Load Template (optional)</label>
                <select
                  className="input"
                  value={selectedTemplateId}
                  onChange={(e) => applyTemplate(e.target.value)}
                >
                  <option value="">— Select a template —</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}{t.category ? ` (${t.category})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!isMergeMode && (
              <div>
                <label className="label">To</label>
                <input className="input" value={form.to} onChange={(e) => update("to", e.target.value)} placeholder="Recipient email" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">CC</label>
                <input className="input" value={form.cc} onChange={(e) => update("cc", e.target.value)} placeholder="CC email" />
              </div>
              {!isMergeMode && (
                <div>
                  <label className="label">BCC</label>
                  <input className="input" value={form.bcc} onChange={(e) => update("bcc", e.target.value)} placeholder="BCC emails (comma separated)" />
                </div>
              )}
            </div>
            <div>
              <label className="label">Subject</label>
              <input className="input" value={form.subject} onChange={(e) => update("subject", e.target.value)} />
            </div>

            {/* Personalization */}
            {hasMarkers && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-3">
                <p className="text-xs font-semibold text-blue-800 mb-1">Personalization</p>

                {/* Salutation */}
                {editableText.includes(MARKER_DEAR) && (
                  <div className="flex items-start gap-3">
                    <span className="text-xs font-semibold text-gray-600 w-36 flex-shrink-0 pt-1.5">Salutation</span>
                    <div className="flex-1 space-y-1.5">
                      <select
                        className="input text-sm"
                        value={dearName}
                        onChange={(e) => setDearName(e.target.value)}
                      >
                        <option value="">Default Salutation</option>
                        {/* Per-recipient options — only when mergeRecipients is present */}
                        {hasMergeRecipients && (
                          <>
                            <option value="__company__">Company Name (per recipient)</option>
                            <option value="__contact__">Contact Name (per recipient)</option>
                          </>
                        )}
                        {/* Static options from publisherFields (single publisher) */}
                        {publisherFields.map((f) => (
                          <option key={f.label} value={f.value}>{f.label}: {f.value}</option>
                        ))}
                        <option value="__custom__">Custom name…</option>
                      </select>
                      {dearName === "__custom__" && (
                        <input
                          className="input text-sm"
                          value={dearCustom}
                          onChange={(e) => setDearCustom(e.target.value)}
                          placeholder="Enter name…"
                        />
                      )}
                      {isMergeMode && mergeRecipients && mergeRecipients.length > 0 && (
                        <div className="text-xs text-indigo-600 bg-indigo-50 rounded px-2 py-1.5 space-y-0.5">
                          <p className="font-medium">Sample personalization:</p>
                          {mergeRecipients.slice(0, 3).map((r) => (
                            <p key={r.id} className="text-indigo-500">
                              → Dear {getDearForRecipient(r)},
                            </p>
                          ))}
                          {mergeRecipients.length > 3 && (
                            <p className="text-indigo-400">…and {mergeRecipients.length - 3} more</p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Complimentary Close */}
                {editableText.includes(MARKER_CLOSE) && (
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-semibold text-gray-600 w-36 flex-shrink-0">Complimentary Close</span>
                    <select
                      className="input text-sm flex-1"
                      value={closeValue}
                      onChange={(e) => setCloseValue(e.target.value)}
                    >
                      <option value="">Default Complimentary Close</option>
                      {CLOSE_OPTIONS.map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                      <option value="__custom__">Custom…</option>
                    </select>
                    {closeValue === "__custom__" && (
                      <input
                        className="input text-sm w-36"
                        value={closeCustom}
                        onChange={(e) => setCloseCustom(e.target.value)}
                        placeholder="e.g. With gratitude"
                      />
                    )}
                  </div>
                )}

                {/* Signature */}
                {hasSigMarker && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-gray-600 w-36 flex-shrink-0">Signature</span>
                      <select
                        className="input text-sm flex-1"
                        value={sigContactId}
                        onChange={(e) => setSigContactId(e.target.value)}
                      >
                        <option value="">Default Signature</option>
                        <option value="__logged__">Current User ({session?.user?.name || "me"})</option>
                        {contacts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.fullName}{c.designation ? ` — ${c.designation}` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    {sigLines.length > 0 && (
                      <div className="ml-[156px] border-l-2 border-blue-200 pl-3 space-y-0.5">
                        {sigLines.map((line, i) => (
                          <p key={i} className={`text-xs ${i === 0 ? "font-medium text-gray-800" : "text-gray-500"}`}>
                            {i === 3 ? (
                              <a href={line} target="_blank" rel="noreferrer" className="text-blue-500 hover:underline">{line}</a>
                            ) : line}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Message Body */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label !mb-0">Message Body</label>
                <div className="flex items-center gap-1 flex-wrap justify-end">
                  <span className="text-xs text-gray-400 mr-1">Insert:</span>
                  {[
                    { label: "Salutation", token: MARKER_DEAR },
                    { label: "Close", token: MARKER_CLOSE },
                    { label: "Signature", token: MARKER_SIGNATURE },
                    { label: "Sig. Name", token: MARKER_SIG_NAME },
                    { label: "Sig. Title", token: MARKER_SIG_TITLE },
                  ].map(({ label, token }) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => insertAtCursor(token)}
                      className="text-xs px-2 py-0.5 rounded-full border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 font-mono"
                      title={`Insert ${token}`}
                    >
                      {label}
                    </button>
                  ))}
                  {publisherFields.length > 0 && publisherFields.map((f) => (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => insertAtCursor(f.value)}
                      className="text-xs px-2 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      title={`Insert: ${f.value}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                ref={textareaRef}
                className="input h-44 resize-y text-sm"
                value={isMergeMode ? editableText : (hasMarkers ? resolvedText : editableText)}
                onChange={(e) => handleTextChange(e.target.value)}
                placeholder="Write your email message here..."
              />
              {isMergeMode ? (
                <p className="text-xs text-indigo-600 mt-1">
                  Mail merge active — <span className="font-mono bg-indigo-50 px-1 rounded">{"{{DEAR_NAME}}"}</span> and other markers are replaced individually per recipient at send time.
                </p>
              ) : (
                <p className="text-xs text-gray-400 mt-1">Plain text — formatted as a branded Tyroo Digital email when sent.</p>
              )}
            </div>

            {/* Preview */}
            <div>
              <button
                type="button"
                className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                onClick={() => setShowPreview((v) => !v)}
              >
                {showPreview ? "Hide preview" : `Show email preview${isMergeMode ? " (first recipient)" : ""}`}
              </button>
              {showPreview && (
                <div
                  className="border border-gray-200 rounded-md overflow-hidden max-h-80 overflow-y-auto mt-2"
                  dangerouslySetInnerHTML={{ __html: previewHtml }}
                />
              )}
            </div>
          </>
        )}
      </div>
      {!sent && (
        <div className="modal-footer">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={handleSend} disabled={sending} className="btn-primary flex items-center gap-2">
            {sending ? (
              <>
                <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                {sendProgress || "Sending…"}
              </>
            ) : isMergeMode ? (
              `Send ${mergeRecipients!.length} Emails (Mail Merge)`
            ) : (
              "Send Email"
            )}
          </button>
        </div>
      )}
    </Modal>
  );
}
