"use client";

import { useEffect, useRef, useState } from "react";

type DialogState =
  | { kind: "confirm"; title: string; message: string; confirmLabel: string; cancelLabel: string; destructive: boolean; resolve: (v: boolean) => void }
  | { kind: "alert"; title: string; message: string; okLabel: string; resolve: () => void }
  | { kind: "prompt"; title: string; message?: string; value: string; placeholder?: string; resolve: (v: string | null) => void };

// In-app replacement for window.confirm/alert/prompt, which are silently
// no-op (return false/undefined, no thrown error) inside sandboxed iframes
// and some embedded webviews — a guarded action wired to native confirm()
// just looks dead in those contexts instead of failing loudly.
export function useDialogs() {
  const [state, setState] = useState<DialogState | null>(null);

  function confirm(opts: { title: string; message: string; confirmLabel?: string; cancelLabel?: string; destructive?: boolean }): Promise<boolean> {
    return new Promise((resolve) => {
      setState({
        kind: "confirm", title: opts.title, message: opts.message,
        confirmLabel: opts.confirmLabel ?? "Confirm", cancelLabel: opts.cancelLabel ?? "Cancel",
        destructive: !!opts.destructive, resolve,
      });
    });
  }

  function alertDialog(opts: { title: string; message: string; okLabel?: string }): Promise<void> {
    return new Promise((resolve) => {
      setState({ kind: "alert", title: opts.title, message: opts.message, okLabel: opts.okLabel ?? "OK", resolve });
    });
  }

  function promptDialog(opts: { title: string; message?: string; defaultValue?: string; placeholder?: string }): Promise<string | null> {
    return new Promise((resolve) => {
      setState({ kind: "prompt", title: opts.title, message: opts.message, value: opts.defaultValue ?? "", placeholder: opts.placeholder, resolve });
    });
  }

  const dialogNode = state && <DialogRenderer state={state} onChange={setState} onDone={() => setState(null)} />;

  return { confirm, alert: alertDialog, prompt: promptDialog, dialogNode };
}

function DialogRenderer({ state, onChange, onDone }: { state: DialogState; onChange: (s: DialogState) => void; onDone: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);

  function cancel() {
    if (state.kind === "confirm") state.resolve(false);
    else if (state.kind === "prompt") state.resolve(null);
    else state.resolve();
    onDone();
  }

  function confirmAction() {
    if (state.kind === "confirm") state.resolve(true);
    else if (state.kind === "prompt") state.resolve(state.value);
    else state.resolve();
    onDone();
  }

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key === "Escape") { e.preventDefault(); cancel(); }
      else if (e.key === "Enter" && state.kind !== "prompt") { e.preventDefault(); confirmAction(); }
    }
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>("[data-dialog-autofocus]")?.focus();
  }, []);

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && cancel()}>
      <div ref={rootRef} className="modal w-full max-w-sm">
        <div className="modal-header">
          <h2 className="text-base font-semibold text-gray-900">{state.title}</h2>
        </div>
        <div className="modal-body">
          {state.kind === "prompt" ? (
            <div className="space-y-2">
              {state.message && <p className="text-sm text-gray-600">{state.message}</p>}
              <input
                data-dialog-autofocus
                className="input"
                value={state.value}
                placeholder={state.placeholder}
                onChange={(e) => onChange({ ...state, value: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); confirmAction(); } }}
              />
            </div>
          ) : (
            <p className="text-sm text-gray-600 whitespace-pre-line">{state.message}</p>
          )}
        </div>
        <div className="modal-footer">
          {state.kind !== "alert" && (
            <button data-dialog-autofocus={state.kind !== "prompt" || undefined} onClick={cancel} className="btn-secondary btn-sm">
              {state.kind === "confirm" ? state.cancelLabel : "Cancel"}
            </button>
          )}
          <button onClick={confirmAction} className={`btn-sm ${state.kind === "confirm" && state.destructive ? "btn-danger" : "btn-primary"}`}>
            {state.kind === "confirm" ? state.confirmLabel : state.kind === "alert" ? state.okLabel : "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}
