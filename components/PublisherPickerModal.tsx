"use client";

import { useState } from "react";
import Modal from "./Modal";

export interface PickablePublisher {
  id: string;
  companyName: string;
  emailId: string;
  publisherContactName?: string;
}

interface Props {
  publishers: PickablePublisher[];
  title?: string;
  onConfirm: (selected: PickablePublisher[]) => void;
  onClose: () => void;
}

export default function PublisherPickerModal({ publishers, title = "Select Publishers", onConfirm, onClose }: Props) {
  const withEmail = publishers.filter((p) => p.emailId?.trim());
  const noEmail = publishers.filter((p) => !p.emailId?.trim());

  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    new Set(withEmail.map((p) => p.id))
  );

  const filtered = withEmail.filter(
    (p) =>
      !search ||
      p.companyName.toLowerCase().includes(search.toLowerCase()) ||
      (p.publisherContactName || "").toLowerCase().includes(search.toLowerCase()) ||
      p.emailId.toLowerCase().includes(search.toLowerCase())
  );

  const allFilteredSelected = filtered.length > 0 && filtered.every((p) => selectedIds.has(p.id));
  const noneFilteredSelected = filtered.every((p) => !selectedIds.has(p.id));

  function toggle(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filtered.forEach((p) => next.delete(p.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filtered.forEach((p) => next.add(p.id));
        return next;
      });
    }
  }

  const selectedCount = withEmail.filter((p) => selectedIds.has(p.id)).length;
  const selectedPublishers = withEmail.filter((p) => selectedIds.has(p.id));

  return (
    <Modal title={title} onClose={onClose} maxWidth="max-w-xl">
      <div className="modal-body space-y-3">
        {/* Stats row */}
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-600">
            <span className="font-semibold text-gray-900">{selectedCount}</span>
            <span className="text-gray-500"> of {withEmail.length} publishers selected</span>
            {noEmail.length > 0 && (
              <span className="text-amber-600 ml-1.5 text-xs">· {noEmail.length} skipped (no email)</span>
            )}
          </p>
          <button
            onClick={toggleAll}
            className="text-xs text-blue-600 hover:underline font-medium"
          >
            {allFilteredSelected ? "Deselect all" : noneFilteredSelected ? "Select all" : "Select all visible"}
          </button>
        </div>

        {/* Search */}
        <input
          className="input text-sm"
          placeholder="Search by company, contact name, or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />

        {/* Publisher list */}
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
            {filtered.length === 0 ? (
              <p className="text-center text-sm text-gray-400 py-8">No publishers match your search.</p>
            ) : (
              filtered.map((p) => (
                <label key={p.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer group">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-blue-600 flex-shrink-0"
                    checked={selectedIds.has(p.id)}
                    onChange={() => toggle(p.id)}
                  />
                  <div className="w-7 h-7 bg-blue-600 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                    {p.companyName[0]?.toUpperCase() || "?"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{p.companyName}</p>
                    <p className="text-xs text-gray-400 truncate">
                      {p.publisherContactName ? `${p.publisherContactName} · ` : ""}
                      {p.emailId}
                    </p>
                  </div>
                </label>
              ))
            )}
          </div>
          {withEmail.length > 10 && (
            <div className="px-4 py-2 bg-gray-50 border-t border-gray-200">
              <p className="text-xs text-gray-400">{withEmail.length} publishers with email addresses</p>
            </div>
          )}
        </div>

        {/* No-email notice */}
        {noEmail.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2 text-xs text-amber-700">
            <span className="font-semibold">Skipped ({noEmail.length}):</span>{" "}
            {noEmail.map((p) => p.companyName).join(", ")}
          </div>
        )}
      </div>
      <div className="modal-footer">
        <button onClick={onClose} className="btn-secondary">Cancel</button>
        <button
          onClick={() => onConfirm(selectedPublishers)}
          disabled={selectedCount === 0}
          className="btn-primary flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          Draft email for {selectedCount} publisher{selectedCount !== 1 ? "s" : ""}
        </button>
      </div>
    </Modal>
  );
}
