"use client";

import { useEffect, useState } from "react";

const EMPTY = {
  smtp_host: "",
  smtp_port: "587",
  smtp_user: "",
  smtp_pass: "",
  smtp_from: "",
  email_cc: "",
  trackier_api_key: "",
  trackier_base_url: "",
};

const EMPTY_PROFILE = { name: "", email: "", designation: "", phone: "", linkedin: "" };

export default function SettingsPage() {
  const [form, setForm] = useState({ ...EMPTY });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [showPass, setShowPass] = useState(false);
  const [showTrackierKey, setShowTrackierKey] = useState(false);
  const [testingTrackier, setTestingTrackier] = useState(false);
  const [trackierTestResult, setTrackierTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [profile, setProfile] = useState({ ...EMPTY_PROFILE });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedProfile, setSavedProfile] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        setForm((prev) => ({ ...prev, ...data }));
        setLoading(false);
      });
    fetch("/api/users/me")
      .then((r) => r.json())
      .then((data) => {
        if (data?.email) {
          setProfile({
            name: data.name || "",
            email: data.email || "",
            designation: data.designation || "",
            phone: data.phone || "",
            linkedin: data.linkedin || "",
          });
        }
      });
  }, []);

  async function handleSaveProfile() {
    setSavingProfile(true);
    setSavedProfile(false);
    await fetch("/api/users/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    });
    setSavingProfile(false);
    setSavedProfile(true);
    setTimeout(() => setSavedProfile(false), 3000);
  }

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  async function handleTestTrackier() {
    setTestingTrackier(true);
    setTrackierTestResult(null);
    const res = await fetch("/api/trackier?type=campaigns");
    const data = await res.json();
    setTestingTrackier(false);
    if (!res.ok) {
      setTrackierTestResult({ ok: false, message: data.error || "Connection failed" });
    } else {
      const count = data?.data?.campaigns?.length ?? data?.campaigns?.length ?? "?";
      setTrackierTestResult({ ok: true, message: `Connected! Found ${count} campaign${count !== 1 ? "s" : ""} in Trackier.` });
    }
  }

  async function handleTestEmail() {
    setTesting(true);
    setTestResult(null);
    const res = await fetch("/api/settings/test-email", { method: "POST" });
    const data = await res.json();
    setTesting(false);
    setTestResult(res.ok ? { ok: true, message: "Test email sent successfully! Check your inbox." } : { ok: false, message: data.error || "Failed to send test email" });
  }

  function set(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-gray-400">Loading settings...</div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-500 mt-0.5">Configure email and application settings</p>
      </div>

      {/* My Profile */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-gray-100 pb-4">
          <div className="w-8 h-8 bg-indigo-100 rounded-lg flex items-center justify-center">
            <svg className="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-800">My Profile</h2>
            <p className="text-xs text-gray-500">Your details are used in email signatures when you select &quot;Current User&quot;</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Name</label>
            <input className="input bg-gray-50" value={profile.name} readOnly disabled />
          </div>
          <div>
            <label className="label">Email</label>
            <input className="input bg-gray-50" value={profile.email} readOnly disabled />
          </div>
          <div className="col-span-2">
            <label className="label">Designation / Title</label>
            <input
              className="input"
              value={profile.designation}
              onChange={(e) => setProfile((p) => ({ ...p, designation: e.target.value }))}
              placeholder="e.g. Publisher Partnerships Manager"
            />
          </div>
          <div>
            <label className="label">Phone</label>
            <input
              className="input"
              value={profile.phone}
              onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
              placeholder="+91 98xxx xxxxx"
            />
          </div>
          <div>
            <label className="label">LinkedIn URL</label>
            <input
              className="input"
              value={profile.linkedin}
              onChange={(e) => setProfile((p) => ({ ...p, linkedin: e.target.value }))}
              placeholder="https://linkedin.com/in/yourname"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-gray-100">
          <button onClick={handleSaveProfile} disabled={savingProfile} className="btn-primary btn-sm flex items-center gap-1.5">
            {savingProfile ? "Saving…" : savedProfile ? "Saved ✓" : "Save Profile"}
          </button>
        </div>
      </div>

      {/* Trackier Integration */}
      <div className="card p-5 space-y-5">
        <div className="flex items-center gap-2 border-b border-gray-100 pb-4">
          <div className="w-8 h-8 bg-violet-100 rounded-lg flex items-center justify-center">
            <svg className="w-4 h-4 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-800">Trackier Integration</h2>
            <p className="text-xs text-gray-500">Sync campaigns and publishers directly from your Trackier account</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="label">Trackier Base URL</label>
            <input
              className="input font-mono text-sm"
              value={form.trackier_base_url}
              onChange={(e) => set("trackier_base_url", e.target.value)}
              placeholder="https://ads.tyroocentral.com"
            />
            <p className="text-xs text-gray-400 mt-1">Enter <strong>just your domain</strong>, no path suffix — e.g. <span className="font-mono">https://ads.tyroocentral.com</span>. The portal will append <span className="font-mono">/v2/campaigns</span> and <span className="font-mono">/v2/publishers</span> automatically.</p>
          </div>

          <div>
            <label className="label">API Key</label>
            <div className="relative">
              <input
                type={showTrackierKey ? "text" : "password"}
                className="input pr-10 font-mono text-sm"
                value={form.trackier_api_key}
                onChange={(e) => set("trackier_api_key", e.target.value)}
                placeholder="Paste your Trackier API key"
              />
              <button
                type="button"
                onClick={() => setShowTrackierKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  {showTrackierKey
                    ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                    : <><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></>
                  }
                </svg>
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-1">Found in Trackier → Settings → API Keys</p>
          </div>
        </div>

        {trackierTestResult && (
          <div className={`rounded-md px-3 py-2.5 text-sm flex items-start gap-2 ${trackierTestResult.ok ? "bg-green-50 border border-green-200 text-green-700" : "bg-red-50 border border-red-200 text-red-700"}`}>
            <span className="mt-0.5 flex-shrink-0">{trackierTestResult.ok ? "✓" : "✗"}</span>
            <span>{trackierTestResult.message}</span>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-gray-100">
          <button
            onClick={handleTestTrackier}
            disabled={testingTrackier || !form.trackier_api_key || !form.trackier_base_url}
            className="btn-secondary btn-sm flex items-center gap-1.5"
          >
            {testingTrackier ? (
              <>
                <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Testing…
              </>
            ) : "Test Connection"}
          </button>
          <button onClick={handleSave} disabled={saving} className="btn-primary btn-sm">
            {saving ? "Saving…" : saved ? "Saved ✓" : "Save Settings"}
          </button>
        </div>
      </div>

      {/* Email Configuration */}
      <div className="card p-5 space-y-5">
        <div className="flex items-center gap-2 border-b border-gray-100 pb-4">
          <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
            <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-800">Email (SMTP)</h2>
            <p className="text-xs text-gray-500">Used for sending campaign briefs and outreach emails</p>
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2 text-xs text-amber-700">
          For Gmail, use an <strong>App Password</strong> (not your account password). Enable 2FA → Google Account → Security → App passwords.
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="label">SMTP Host</label>
            <input
              className="input"
              value={form.smtp_host}
              onChange={(e) => set("smtp_host", e.target.value)}
              placeholder="smtp.gmail.com"
            />
          </div>

          <div>
            <label className="label">SMTP Port</label>
            <input
              className="input"
              value={form.smtp_port}
              onChange={(e) => set("smtp_port", e.target.value)}
              placeholder="587"
            />
            <p className="text-xs text-gray-400 mt-1">587 (TLS) or 465 (SSL)</p>
          </div>

          <div>
            <label className="label">SMTP Username</label>
            <input
              type="email"
              className="input"
              value={form.smtp_user}
              onChange={(e) => set("smtp_user", e.target.value)}
              placeholder="you@gmail.com"
            />
          </div>

          <div className="col-span-2">
            <label className="label">SMTP Password / App Password</label>
            <div className="relative">
              <input
                type={showPass ? "text" : "password"}
                className="input pr-10"
                value={form.smtp_pass}
                onChange={(e) => set("smtp_pass", e.target.value)}
                placeholder="Leave blank to keep current password"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPass ? (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="label">From Address</label>
            <input
              type="email"
              className="input"
              value={form.smtp_from}
              onChange={(e) => set("smtp_from", e.target.value)}
              placeholder="Same as username if blank"
            />
          </div>

          <div>
            <label className="label">Default CC</label>
            <input
              type="email"
              className="input"
              value={form.email_cc}
              onChange={(e) => set("email_cc", e.target.value)}
              placeholder="cc@example.com"
            />
            <p className="text-xs text-gray-400 mt-1">Added to all outbound emails by default</p>
          </div>
        </div>

        {/* Test result */}
        {testResult && (
          <div className={`rounded-md px-3 py-2.5 text-sm flex items-start gap-2 ${testResult.ok ? "bg-green-50 border border-green-200 text-green-700" : "bg-red-50 border border-red-200 text-red-700"}`}>
            <span className="mt-0.5 flex-shrink-0">{testResult.ok ? "✓" : "✗"}</span>
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-gray-100">
          <button
            onClick={handleTestEmail}
            disabled={testing || !form.smtp_user}
            className="btn-secondary btn-sm flex items-center gap-1.5"
          >
            {testing ? (
              <>
                <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Sending test…
              </>
            ) : (
              <>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
                Send test email
              </>
            )}
          </button>

          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-primary btn-sm flex items-center gap-1.5"
          >
            {saving ? (
              "Saving…"
            ) : saved ? (
              <>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Saved
              </>
            ) : "Save Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
