"use client";

import { useEffect, useState } from "react";

interface EmailLog {
  id: string;
  sentTo: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  type: string;
  sentAt: string;
  sentBy: { name: string; email: string };
}

export default function EmailLogsPage() {
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<EmailLog | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/email/logs");
    setLogs(await res.json());
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const filtered = logs.filter((l) =>
    l.subject.toLowerCase().includes(search.toLowerCase()) ||
    l.sentTo.toLowerCase().includes(search.toLowerCase()) ||
    (l.type || "").toLowerCase().includes(search.toLowerCase())
  );

  const typeColor = (t: string) =>
    t?.includes("bulk") ? "badge-yellow" : t?.includes("brief") ? "badge-blue" : "badge-gray";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Email Logs</h1>
          <p className="text-sm text-gray-500 mt-0.5">{logs.length} emails sent</p>
        </div>
      </div>

      <input
        className="input max-w-xs"
        placeholder="Search emails..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="card">
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th className="pk-cell">ID</th>
                <th>Sent By</th>
                <th>To</th>
                <th>CC</th>
                <th>BCC (count)</th>
                <th>Subject</th>
                <th>Type</th>
                <th>Sent At</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="text-center py-8 text-gray-400">Loading...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={9} className="text-center py-8 text-gray-400">No emails logged yet</td></tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id}>
                    <td className="pk-cell font-mono text-xs" title={log.id}>{log.id.slice(0, 8)}...</td>
                    <td>
                      <div>
                        <p className="text-xs font-medium">{log.sentBy?.name || "-"}</p>
                        <p className="text-xs text-gray-400">{log.sentBy?.email || ""}</p>
                      </div>
                    </td>
                    <td className="text-xs">{log.sentTo}</td>
                    <td className="text-xs">{log.cc || "-"}</td>
                    <td className="text-center text-xs">
                      {log.bcc ? log.bcc.split(",").length : 0}
                    </td>
                    <td>{log.subject}</td>
                    <td>
                      <span className={`badge ${typeColor(log.type)}`}>{log.type || "general"}</span>
                    </td>
                    <td className="text-xs text-gray-500">{new Date(log.sentAt).toLocaleString()}</td>
                    <td>
                      <button onClick={() => setPreview(log)} className="btn-secondary btn-sm">Preview</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {preview && (
        <div className="modal-overlay" onClick={() => setPreview(null)}>
          <div className="modal max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="text-base font-semibold text-gray-900 truncate">{preview.subject}</h2>
              <button onClick={() => setPreview(null)} className="w-7 h-7 flex items-center justify-center rounded-md text-gray-400 hover:bg-gray-100">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="modal-body space-y-3">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-gray-500">To:</span> {preview.sentTo}</div>
                <div><span className="text-gray-500">CC:</span> {preview.cc || "-"}</div>
                <div className="col-span-2"><span className="text-gray-500">BCC:</span> {preview.bcc || "-"}</div>
                <div><span className="text-gray-500">Sent By:</span> {preview.sentBy?.name}</div>
                <div><span className="text-gray-500">Sent At:</span> {new Date(preview.sentAt).toLocaleString()}</div>
              </div>
              <div className="border border-gray-200 rounded-md p-4 bg-white max-h-96 overflow-y-auto"
                dangerouslySetInnerHTML={{ __html: preview.body }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
