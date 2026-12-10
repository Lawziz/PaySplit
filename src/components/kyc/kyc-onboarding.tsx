"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeCountryCode } from "@/lib/phone";
import { normalizeDojahWidgetId } from "@/lib/kyc/dojah-widget";

type Profile = { country?: string | null; phone?: string | null; expected_salary_day?: number | null; kyc_status?: string | null };
type Verification = {
  id: string;
  reference_id?: string | null;
  identity_type: "bvn" | "nin" | null;
  identifier_masked: string | null;
  identity_status: string;
  face_status: string;
  liveness_status: string;
  overall_status: string;
};
type WidgetSession = {
  reference_id: string;
  app_id: string;
  public_key: string;
  widget_id: string;
  fallback_mode: boolean;
  user: { id: string; email: string; first_name: string; last_name: string; phone: string; country: string };
};
type DojahWidgetOptions = {
  app_id: string;
  p_key: string;
  type: string;
  config: { widget_id: string };
  reference_id: string;
  user_data: Record<string, string>;
  onSuccess: (result: unknown) => void;
  onError: (error: unknown) => void;
  onClose: () => void;
};
type DojahWidget = { setup: () => void; open: () => void };

declare global {
  interface Window {
    Connect?: new (options: DojahWidgetOptions) => DojahWidget;
  }
}

let dojahSdkLoading: Promise<void> | null = null;

function loadDojahSdk(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("The Dojah widget can only load in a browser."));
  if (window.Connect) return Promise.resolve();
  if (dojahSdkLoading) return dojahSdkLoading;

  dojahSdkLoading = new Promise<void>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>("script[data-dojah-easyonboard]");
    let settled = false;
    let timeout = 0;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (error) {
        script?.remove();
        reject(error);
      }
      else resolve();
    };
    const onLoad = () => {
      if (script) script.dataset.loaded = "true";
      if (typeof window.Connect === "function") finish();
      else finish(new Error("The Dojah SDK loaded but its Connect widget is unavailable."));
    };
    const onError = () => {
      if (script) script.dataset.loadError = "true";
      finish(new Error("The Dojah verification widget could not be loaded."));
    };

    if (script?.dataset.loadError === "true") {
      finish(new Error("The Dojah verification widget could not be loaded."));
      return;
    }
    if (script?.dataset.loaded === "true") {
      finish(new Error("The Dojah SDK loaded but its Connect widget is unavailable."));
      return;
    }

    timeout = window.setTimeout(
      () => finish(new Error("Timed out while loading the Dojah verification widget.")),
      15000,
    );
    if (!script) {
      script = document.createElement("script");
      script.src = "https://widget.dojah.io/widget.js";
      script.async = true;
      script.dataset.dojahEasyonboard = "true";
    }
    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
    if (!script.isConnected) document.head.appendChild(script);
  }).catch((error: unknown) => {
    dojahSdkLoading = null;
    throw error;
  });

  return dojahSdkLoading;
}

const countries = [{ value: "NG", label: "Nigeria", dial: "+234" }, { value: "GH", label: "Ghana", dial: "+233" }, { value: "KE", label: "Kenya", dial: "+254" }];
const statusLabels: Record<string, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  pending_review: "Pending review",
  action_required: "Action required",
  approved: "Approved",
  rejected: "Rejected",
  reverification_required: "Re-verification required",
};
const retryableStatuses = new Set(["rejected", "action_required", "reverification_required"]);

export function KycOnboarding({ profile, latestVerification }: { profile: Profile | null; latestVerification: Verification | null }) {
  const profileCountry = profile?.country ? normalizeCountryCode(profile.country) : "NG";
  const [step, setStep] = useState(profileCountry && profile?.phone ? 2 : 1);
  const [country, setCountry] = useState(profileCountry);
  const [phone, setPhone] = useState(profile?.phone?.replace(/^\+234/, "") || "");
  const [salaryDay, setSalaryDay] = useState(profile?.expected_salary_day?.toString() || "");
  const [identityType, setIdentityType] = useState<"bvn" | "nin">(latestVerification?.identity_type || "bvn");
  const [identifier, setIdentifier] = useState("");
  const [consent, setConsent] = useState(false);
  const [verification, setVerification] = useState<Verification | null>(latestVerification);
  const [session, setSession] = useState<WidgetSession | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedCountry = countries.find((item) => item.value === country);
  const status = verification?.overall_status || profile?.kyc_status || "not_started";
  const approved = status === "approved";

  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);

  useEffect(() => {
    const referenceId = session?.reference_id || verification?.reference_id;
    if (!referenceId || ["approved", "rejected"].includes(status)) return;
    let active = true;
    const poll = async () => {
      try {
        const response = await fetch(`/api/kyc/status?reference_id=${encodeURIComponent(referenceId)}`, { cache: "no-store" });
        const body = await response.json();
        if (active && response.ok && body.verification) setVerification(body.verification as Verification);
      } catch {
        if (active) setError("We could not refresh your verification status. We will keep trying.");
      }
    };
    void poll();
    const timer = window.setInterval(poll, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [session?.reference_id, verification?.reference_id, status]);

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, phone, expectedSalaryDay: salaryDay ? Number(salaryDay) : null }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "We could not save your profile.");
      setMessage("Profile details saved.");
      setStep(2);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We could not save your profile.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshStatus(referenceId = session?.reference_id) {
    if (!referenceId) return;
    const response = await fetch(`/api/kyc/status?reference_id=${encodeURIComponent(referenceId)}`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "We could not refresh your verification status.");
    if (body.verification) setVerification(body.verification as Verification);
  }

  async function syncProviderStatus(referenceId: string) {
    const response = await fetch("/api/kyc/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ referenceId }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "We could not check your status with Dojah.");
    await refreshStatus(referenceId);
  }

  async function checkProviderStatus() {
    const referenceId = session?.reference_id || verification?.reference_id;
    if (!referenceId) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await syncProviderStatus(referenceId);
      setMessage("Dojah status refreshed. If it is still pending, the provider has not finalized the review yet.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We could not check your status with Dojah.");
    } finally {
      setBusy(false);
    }
  }

  async function startVerification() {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/kyc/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identityType, consent, consentVersion: "kyc-consent-v1" }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "We could not start identity verification.");
      setSession(body as WidgetSession);
      setVerification(body.verification as Verification);
      setMessage("Your secure verification session is ready.");
      if (body.fallback_mode) setStep(body.verification?.identity_status === "verified" ? 4 : 3);
      else {
        setStep(2);
        await launchWidget(body as WidgetSession);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We could not start identity verification.");
    } finally {
      setBusy(false);
    }
  }

  async function launchWidget(widgetSession: WidgetSession) {
    await loadDojahSdk();
    if (typeof window === "undefined" || !window.Connect) {
      throw new Error("The Dojah verification widget is unavailable.");
    }
    const widgetId = normalizeDojahWidgetId(widgetSession.widget_id);
    if (!widgetId) throw new Error("The Dojah widget ID is not configured.");
    const connect = new window.Connect({
      app_id: widgetSession.app_id,
      p_key: widgetSession.public_key,
      type: "custom",
      config: { widget_id: widgetId },
      reference_id: widgetSession.reference_id,
      user_data: {
        email: widgetSession.user.email,
        first_name: widgetSession.user.first_name,
        last_name: widgetSession.user.last_name,
        phone: widgetSession.user.phone,
        country: widgetSession.user.country,
      },
      onSuccess: () => {
        setMessage("Verification submitted. Checking the provider-confirmed result…");
        void syncProviderStatus(widgetSession.reference_id)
          .then(() => setMessage("Dojah status refreshed. If it is still pending, the provider has not finalized the review yet."))
          .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "We could not check your status with Dojah."));
      },
      onError: () => setError("The verification widget could not complete. You can retry safely."),
      onClose: () => setMessage("Verification was closed. Your status will update if the provider received your submission."),
    });
    connect.setup();
    connect.open();
  }

  async function submitFallbackIdentity(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/kyc/identity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identityType, identifier, consent, consentVersion: "kyc-consent-v1", referenceId: session.reference_id }),
      });
      const body = await response.json();
      if (!response.ok && response.status !== 202) throw new Error(body.message || body.error || "Identity verification could not be completed.");
      if (body.verification) setVerification(body.verification as Verification);
      setMessage(body.message || "Identity submitted. Continue with face verification.");
      if (body.status === "pending_review") return;
      setStep(4);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We could not verify your identity.");
    } finally {
      setBusy(false);
    }
  }

  async function startCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not available in this browser. Open PaySplit over a secure connection.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } } });
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      setCameraReady(true);
    } catch (reason) {
      const name = reason instanceof DOMException ? reason.name : "";
      setCameraError(name === "NotAllowedError" ? "Camera permission was denied. Allow camera access, then try again." : name === "NotFoundError" ? "No camera was found on this device." : "We could not start your camera. Close other apps using it and try again.");
    }
  }

  async function captureAndVerify() {
    if (!videoRef.current || !verification) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const canvas = document.createElement("canvas");
      const video = videoRef.current;
      canvas.width = Math.min(video.videoWidth, 900);
      canvas.height = Math.round(canvas.width * video.videoHeight / video.videoWidth);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your camera could not capture an image.");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const response = await fetch("/api/kyc/face", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verificationId: verification.id, image: canvas.toDataURL("image/jpeg", 0.82) }),
      });
      const body = await response.json();
      if (!response.ok && response.status !== 202) throw new Error(body.message || body.error || "Face verification failed. Please retake your photo.");
      setMessage(body.message || "Your selfie has been submitted. Final status will be confirmed by the provider.");
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraReady(false);
      const referenceId = session?.reference_id || verification.reference_id;
      if (referenceId) {
        void syncProviderStatus(referenceId)
          .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "We could not check your status with Dojah."));
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We could not verify your face.");
    } finally {
      setBusy(false);
    }
  }

  const retryAllowed = retryableStatuses.has(status);
  const widgetStarted = Boolean(session && !session.fallback_mode);

  return <section className="mx-auto w-full max-w-[520px] overflow-hidden rounded-[24px] border border-slate-200 bg-white text-slate-900 shadow-xl">
    <div className="px-5 pb-5 pt-6 sm:px-7">
      <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-lg">←</span><h2 className="text-[17px] font-semibold">Profile Verification</h2></div>
      <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-3">
        <span className="text-xs text-slate-500">Verification status</span>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${approved ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{statusLabels[status] || statusLabels.not_started}</span>
      </div>
      {!approved && ["in_progress", "pending_review"].includes(status) && (session?.reference_id || verification?.reference_id) && <button type="button" disabled={busy} onClick={() => void checkProviderStatus()} className="mt-3 w-full rounded-xl border border-sky-500 py-2.5 text-sm font-semibold text-sky-700 disabled:opacity-50">{busy ? "Checking with Dojah…" : "Check status with Dojah"}</button>}
      {verification?.identifier_masked && <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">{verification.identity_type?.toUpperCase()} {verification.identifier_masked}</p>}
      <div className="mt-6 border-t border-slate-100 pt-5">
        {approved
          ? <div className="py-8 text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-sky-100 text-5xl text-sky-600">✓</div><h3 className="mt-5 text-xl font-semibold">Identity Approved</h3><p className="mx-auto mt-2 max-w-xs text-sm text-slate-500">Your identity and liveness checks were confirmed by the provider. Salary account provisioning starts automatically.</p></div>
          : step === 1
            ? <form onSubmit={saveProfile} className="space-y-5">
              <div><h3 className="text-sm font-semibold">Profile Basics</h3><p className="mt-1 text-xs leading-5 text-slate-500">Country and phone number are required before identity verification.</p></div>
              <label className="block text-xs font-medium text-slate-700">Mobile Phone Number<div className="mt-2 flex overflow-hidden rounded-xl border border-slate-200"><span className="flex items-center border-r border-slate-200 bg-slate-50 px-3 text-sm text-slate-600">{selectedCountry?.dial || "+234"}</span><input value={phone} onChange={(event) => setPhone(event.target.value)} required maxLength={32} className="min-w-0 flex-1 bg-white px-3 py-3 text-sm text-slate-900 outline-none" placeholder="706 892 4815" /></div></label>
              <label className="block text-xs font-medium text-slate-700">Residence Country<select value={country} onChange={(event) => setCountry(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none">{countries.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label className="block text-xs font-medium text-slate-700">Expected salary day (1–31)<input type="number" min="1" max="31" value={salaryDay} onChange={(event) => setSalaryDay(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none" placeholder="e.g. 25" /></label>
              <Feedback error={error} message={message} />
              <button disabled={busy} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Continue"}</button>
            </form>
            : <div className="space-y-5">
              <div><h3 className="text-sm font-semibold">Identity and Liveness Verification</h3><p className="mt-1 text-xs leading-5 text-slate-500">Choose one Nigerian identity type. Dojah will capture the selected BVN or NIN, perform liveness checks and face matching.</p></div>
              {country !== "NG" && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">International verification is not configured for this country yet.</p>}
              <label className="block text-xs font-medium text-slate-700">Identity type<select disabled={Boolean(session) || status === "in_progress"} value={identityType} onChange={(event) => setIdentityType(event.target.value as "bvn" | "nin")} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 disabled:bg-slate-100"><option value="bvn">BVN</option><option value="nin">NIN</option></select></label>
              <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 h-4 w-4 accent-sky-500" /><span>I consent to PaySplit securely submitting my selected {identityType.toUpperCase()} to verify identity, liveness and face match.</span></label>
              {session && <p className="rounded-lg bg-sky-50 p-3 text-xs text-sky-800">Verification reference: {session.reference_id}</p>}
              {widgetStarted && <div className="rounded-xl border border-slate-200 p-4"><p className="text-sm font-medium">Dojah EasyOnboard</p><p className="mt-1 text-xs text-slate-500">If the widget was closed before submitting, you can reopen it using the same verification reference.</p><button type="button" onClick={() => session && void launchWidget(session).catch((reason) => setError(reason instanceof Error ? reason.message : "Widget could not be opened."))} className="mt-3 w-full rounded-xl border border-sky-500 py-3 text-sm font-semibold text-sky-700">Open verification widget</button></div>}
              {session?.fallback_mode && step === 3 && <form onSubmit={submitFallbackIdentity} className="space-y-4 rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-slate-600">Sandbox fallback: submit one identity number, then complete a selfie face-match step. Final approval still requires provider-confirmed liveness.</p>
                <label className="block text-xs font-medium text-slate-700">{identityType.toUpperCase()}<input value={identifier} onChange={(event) => setIdentifier(event.target.value.replace(/\D/g, "").slice(0, 11))} inputMode="numeric" autoComplete="off" required minLength={11} maxLength={11} pattern="[0-9]{11}" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 tracking-widest" placeholder="Enter 11 digits" /></label>
                <button disabled={busy} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Checking…" : "Verify selected identity"}</button>
              </form>}
              {session?.fallback_mode && step === 4 && <div className="space-y-4 rounded-xl border border-slate-200 p-4">
                <p className="text-sm font-medium">Selfie face match</p>
                <p className="text-xs leading-5 text-slate-500">A face match alone is not liveness approval. Your verification remains pending until Dojah confirms both checks.</p>
                <div className="relative mx-auto aspect-[3/3.5] w-full max-w-[270px] overflow-hidden rounded-[48%] border-2 border-dashed border-sky-400 bg-slate-100">
                  <video ref={videoRef} playsInline muted className={`h-full w-full object-cover ${cameraReady ? "block" : "hidden"}`} />
                  {!cameraReady && <div className="flex h-full flex-col items-center justify-center px-8 text-center text-slate-500"><span className="text-6xl">◉</span><p className="mt-3 text-xs">Camera preview</p></div>}
                </div>
                {cameraError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{cameraError}</p>}
                {!cameraReady ? <button type="button" onClick={() => void startCamera()} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white">Enable Camera</button> : <div className="flex gap-3"><button type="button" onClick={() => { streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null; setCameraReady(false); }} className="flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold">Retake</button><button type="button" disabled={busy} onClick={() => void captureAndVerify()} className="flex-[2] rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Verifying…" : "Take Shot"}</button></div>}
              </div>}
              <Feedback error={error} message={message} />
              {!session && (status === "not_started" || status === "in_progress" || retryAllowed) && <button type="button" disabled={busy || !consent || country !== "NG"} onClick={() => void startVerification()} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Starting…" : retryAllowed ? "Start retry" : status === "in_progress" ? "Resume verification" : "Start verification"}</button>}
              {retryAllowed && <button type="button" disabled={busy || !consent} onClick={() => { setSession(null); setIdentifier(""); setStep(2); }} className="w-full rounded-xl border border-sky-500 py-3 text-sm font-semibold text-sky-700">Start a safe retry</button>}
              {!session && <button type="button" onClick={() => setStep(1)} className="w-full py-1 text-xs text-slate-500 underline">Back to profile</button>}
            </div>}
      </div>
    </div>
  </section>;
}

function Feedback({ error, message }: { error: string; message: string }) {
  if (error) return <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs leading-5 text-rose-700">{error}</p>;
  if (message) return <p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs leading-5 text-emerald-700">{message}</p>;
  return null;
}
