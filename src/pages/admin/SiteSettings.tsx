import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  Globe2,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import AdminResourcePage, { type AdminField } from "../../components/admin/AdminResourcePage";
import { useAdminAuth } from "../../hooks/useAdminAuth";
import { supabase } from "../../lib/supabase";

const siteFields: AdminField[] = [
  { key: "setting_key", label: "Setting key", required: true },
  {
    key: "setting_value",
    label: "Setting value",
    placeholder: "Enter a text value",
    type: "setting-value",
    required: true,
    defaultValue: "",
  },
  {
    key: "is_public",
    label: "Available to the public website",
    type: "checkbox",
    defaultValue: true,
  },
];

type Feedback = { kind: "success" | "error"; message: string } | null;

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block text-sm font-semibold text-[#405c45]">
      {label}
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required
        className="mt-2 min-h-12 w-full rounded-xl border border-[#dfe8d9] bg-[#fffefa] px-4 text-sm font-medium text-[#173b25] outline-none transition placeholder:font-normal placeholder:text-[#a0aa9a] focus:border-[#79ae54] focus:ring-4 focus:ring-[#4abd00]/10"
      />
    </label>
  );
}

function FormFeedback({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  const success = feedback.kind === "success";
  return (
    <div
      role={success ? "status" : "alert"}
      className={`mt-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${
        success
          ? "border-[#d7e8ca] bg-[#f3f9ed] text-[#34772d]"
          : "border-red-200 bg-red-50 text-red-700"
      }`}
    >
      {success ? <Check size={17} className="mt-0.5 shrink-0" /> : <AlertCircle size={17} className="mt-0.5 shrink-0" />}
      <span>{feedback.message}</span>
    </div>
  );
}

export default function SiteSettings() {
  const { user, isAdmin, loading: authLoading } = useAdminAuth();
  const [activeTab, setActiveTab] = useState<"account" | "website">("account");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback>(null);

  async function verifyCurrentPassword(password: string) {
    if (!supabase || !user?.email) throw new Error("Admin account session is unavailable. Sign in again.");
    const { error } = await supabase.auth.signInWithPassword({ email: user.email, password });
    if (error) throw new Error("Current password is incorrect. Please check it and try again.");
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordFeedback(null);
    if (newPassword.length < 8) {
      setPasswordFeedback({ kind: "error", message: "Use at least 8 characters for the new password." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ kind: "error", message: "The new password and confirmation do not match." });
      return;
    }

    setPasswordBusy(true);
    try {
      await verifyCurrentPassword(currentPassword);
      if (!supabase) throw new Error("Supabase is not configured.");
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPasswordFeedback({ kind: "success", message: "Password updated. This admin session stays open; sign out and use the new password the next time you log in." });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (error) {
      setPasswordFeedback({ kind: "error", message: error instanceof Error ? error.message : "Could not update the password. Please try again." });
    } finally {
      setPasswordBusy(false);
    }
  }

  if (authLoading) {
    return <div className="grid min-h-[45vh] place-items-center font-body text-sm text-[#70806d]"><LoaderCircle className="mr-2 inline animate-spin" size={18} /> Loading admin settings…</div>;
  }

  if (!isAdmin || !user) {
    return <div className="mx-auto mt-8 max-w-xl rounded-2xl border border-red-100 bg-white p-6 font-body text-sm text-red-700">Admin account could not be verified. Sign in with an administrator account and try again.</div>;
  }

  return (
    <div className="font-body text-[#173b25]">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-[#72934e]">Save Eco Organic · Admin</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-[-.035em] text-[#153b25] sm:text-[2.15rem]">Settings</h1>
          <p className="mt-1 text-sm text-[#788675]">Manage your admin sign-in and public website settings.</p>
        </div>
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[#dce9d4] bg-white px-3.5 py-2 text-xs font-semibold text-[#4e684d]">
          <ShieldCheck size={15} className="text-[#4a9a2d]" /> Administrator access
        </span>
      </div>

      <div className="mt-6 flex gap-2 border-b border-[#e1e8da]" role="tablist" aria-label="Settings sections">
        <button type="button" role="tab" aria-selected={activeTab === "account"} onClick={() => setActiveTab("account")} className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold transition ${activeTab === "account" ? "border-[#4abd00] text-[#245f1d]" : "border-transparent text-[#7b8778] hover:text-[#315b35]"}`}><UserRound size={16} /> Admin account</button>
        <button type="button" role="tab" aria-selected={activeTab === "website"} onClick={() => setActiveTab("website")} className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold transition ${activeTab === "website" ? "border-[#4abd00] text-[#245f1d]" : "border-transparent text-[#7b8778] hover:text-[#315b35]"}`}><Globe2 size={16} /> Website settings</button>
      </div>

      {activeTab === "account" ? (
        <div className="mt-5 max-w-2xl">
          <section className="rounded-2xl border border-[#e2eadd] bg-white p-5 shadow-[0_8px_24px_rgba(25,60,35,.035)] sm:p-6">
            <div className="flex items-start gap-3 border-b border-[#edf0e9] pb-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eff7e8] text-[#397d2d]"><KeyRound size={18} /></span>
              <div><h2 className="font-heading text-xl font-semibold text-[#153b25]">Admin password</h2><p className="mt-1 text-xs leading-5 text-[#7b8778]">Verify your current password, then set a new password for admin sign-in.</p></div>
            </div>
            <form onSubmit={changePassword} className="mt-4 space-y-3.5">
              <Field label="Current password" type="password" value={currentPassword} onChange={setCurrentPassword} placeholder="Enter current password" autoComplete="current-password" />
              <Field label="New password" type="password" value={newPassword} onChange={setNewPassword} placeholder="At least 8 characters" autoComplete="new-password" />
              <Field label="Confirm new password" type="password" value={confirmPassword} onChange={setConfirmPassword} placeholder="Re-enter new password" autoComplete="new-password" />
              <FormFeedback feedback={passwordFeedback} />
              <button type="submit" disabled={passwordBusy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#17632e] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[#124f25] disabled:cursor-wait disabled:opacity-60">{passwordBusy ? <LoaderCircle size={16} className="animate-spin" /> : <LockKeyhole size={16} />}Save new password</button>
            </form>
            <p className="mt-3 text-[11px] leading-5 text-[#8a9487]">Use at least 8 characters. After a successful update, sign out and log in again with the new password to confirm it works.</p>
          </section>
        </div>
      ) : (
        <div className="mt-5">
          <AdminResourcePage table="site_settings" title="Public website settings" description={'Add support_email for the email and support_phone for the phone number. Both appear in the website footer and Contact page. Keep “Available to the public website” enabled. The key must match exactly.'} fields={siteFields} orderBy="updated_at" />
        </div>
      )}
    </div>
  );
}
