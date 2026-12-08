"use client";

import { useEffect, useRef, useState } from "react";

type Profile = { country?: string | null; phone?: string | null; expected_salary_day?: number | null; kyc_status?: string | null };
type Verification = { id: string; identity_type: "bvn" | "nin"; identifier_masked: string; identity_status: string; face_status: string; liveness_status: string; overall_status: string };

const countries = [{ value: "NG", label: "Nigeria", dial: "+234" }, { value: "GH", label: "Ghana", dial: "+233" }, { value: "KE", label: "Kenya", dial: "+254" }];

export function KycOnboarding({ profile, latestVerification }: { profile: Profile | null; latestVerification: Verification | null }) {
  const [step, setStep] = useState(latestVerification?.identity_status === "verified" ? 3 : 1);
  const [country, setCountry] = useState(profile?.country || "NG");
  const [phone, setPhone] = useState(profile?.phone || "");
  const [salaryDay, setSalaryDay] = useState(profile?.expected_salary_day?.toString() || "");
  const [identityType, setIdentityType] = useState<"bvn" | "nin">(latestVerification?.identity_type || "bvn");
  const [identifier, setIdentifier] = useState("");
  const [consent, setConsent] = useState(false);
  const [verification, setVerification] = useState<Verification | null>(latestVerification);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedCountry = countries.find((item) => item.value === country);
  const status = verification?.overall_status || profile?.kyc_status || "not_started";

  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ country, phone, expectedSalaryDay: salaryDay ? Number(salaryDay) : null }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "We could not save your profile.");
      setMessage("Profile details saved."); setStep(2);
    } catch (err) { setError(err instanceof Error ? err.message : "We could not save your profile. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function submitIdentity(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/kyc/identity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identityType, identifier, consent, consentVersion: "kyc-consent-v1" }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || body.error || "Identity verification could not be completed.");
      setVerification(body.verification); setMessage(body.message || "Identity details matched."); setStep(3);
    } catch (err) { setError(err instanceof Error ? err.message : "We could not verify your identity. Please try again."); }
    finally { setBusy(false); }
  }

  async function startCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) { setCameraError("Camera access is not available in this browser. Open PaySplit in Safari or Chrome over a secure connection."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } } });
      streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      setCameraReady(true);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      setCameraError(name === "NotAllowedError" ? "Camera permission was denied. Allow camera access in your browser settings, then try again." : name === "NotFoundError" ? "No camera was found on this device. Try another device with a front-facing camera." : "We could not start your camera. Close other apps using it and try again.");
    }
  }

  async function captureAndVerify() {
    if (!videoRef.current || !verification) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const canvas = document.createElement("canvas");
      const video = videoRef.current;
      canvas.width = Math.min(video.videoWidth, 900); canvas.height = Math.round(canvas.width * video.videoHeight / video.videoWidth);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your camera could not capture an image. Please try again.");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL("image/jpeg", 0.82);
      const response = await fetch("/api/kyc/face", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ verificationId: verification.id, image }) });
      const body = await response.json();
      if (!response.ok && response.status !== 202) throw new Error(body.message || body.error || "Face verification failed. Please retake your photo.");
      setMessage(body.message || "Your selfie has been submitted.");
      setVerification((current) => current ? { ...current, face_status: body.status === "approved" ? "verified" : "pending_review", overall_status: body.status } : current);
      streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null; setCameraReady(false);
    } catch (err) { setError(err instanceof Error ? err.message : "We could not verify your face. Please try again."); }
    finally { setBusy(false); }
  }

  const approved = status === "approved";
  const pending = status === "pending_review";

  return <section className="mx-auto w-full max-w-[520px] overflow-hidden rounded-[24px] border border-slate-200 bg-white text-slate-900 shadow-xl">
    <div className="px-5 pb-5 pt-6 sm:px-7">
      <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-lg">←</span><h2 className="text-[17px] font-semibold">Profile Verification</h2></div>
      <div className="mt-6 flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-3" aria-label={`Step ${approved ? 3 : step} of 3`}>
        {[1, 2, 3].map((item) => <div key={item} className="flex flex-1 items-center gap-2"><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${item <= (approved || pending ? 3 : step) ? "bg-sky-500 text-white" : "bg-slate-300 text-white"}`}>{item < (approved || pending ? 3 : step) ? "✓" : item}</span>{item < 3 && <span className={`h-px flex-1 ${item < step || approved || pending ? "bg-sky-400" : "bg-slate-200"}`} />}</div>)}
      </div>
      <div className="mt-6 border-t border-slate-100 pt-5">
        {approved ? <div className="py-8 text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-sky-100 text-5xl text-sky-600">✓</div><h3 className="mt-5 text-xl font-semibold">Identity Approved</h3><p className="mx-auto mt-2 max-w-xs text-sm text-slate-500">Your identity and face match have been authenticated by the verification provider.</p><div className="mt-7 rounded-2xl border border-sky-100 p-4 text-left"><p className="text-sm font-semibold">Verification complete</p><p className="mt-1 text-sm text-slate-500">You can continue setting up your PaySplit account.</p></div></div>
        : pending ? <div className="py-8 text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-amber-100 text-4xl text-amber-600">…</div><h3 className="mt-5 text-xl font-semibold">Verification Pending Review</h3><p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">Your identity and face match were received. The required liveness/provider review is not yet confirmed, so financial features remain restricted.</p></div>
        : step === 1 ? <form onSubmit={saveProfile} className="space-y-5">
          <div><h3 className="text-sm font-semibold">Profile Basics</h3><p className="mt-1 text-xs leading-5 text-slate-500">Select your operating region and default currency for salary processing.</p></div>
          <label className="block text-xs font-medium text-slate-700">Mobile Phone Number<div className="mt-2 flex overflow-hidden rounded-xl border border-slate-200"><span className="flex items-center border-r border-slate-200 bg-slate-50 px-3 text-sm text-slate-600">{selectedCountry?.dial || "+234"}</span><input value={phone} onChange={(e) => setPhone(e.target.value)} required minLength={7} maxLength={24} className="min-w-0 flex-1 px-3 py-3 text-sm outline-none" placeholder="803 456 7890" /></div></label>
          <label className="block text-xs font-medium text-slate-700">Residence Country<select value={country} onChange={(e) => setCountry(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none">{countries.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="block text-xs font-medium text-slate-700">Expected salary day (1–31)<input type="number" min="1" max="31" value={salaryDay} onChange={(e) => setSalaryDay(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none" placeholder="e.g. 25" /></label>
          {country !== "NG" && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Nigeria BVN/NIN verification is not available for this country. International verification fields must be enabled for your region before you can continue.</p>}
          <ActionFeedback error={error} message={message} />
          <button disabled={busy || country !== "NG"} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Continue"}</button>
        </form>
        : step === 2 ? <form onSubmit={submitIdentity} className="space-y-5">
          <div><h3 className="text-sm font-semibold">Select Verification Region</h3><p className="mt-1 text-xs leading-5 text-slate-500">Provide the government identification credential corresponding to your country. You only need to submit one Nigerian identity number.</p></div>
          <label className="block text-xs font-medium text-slate-700">Identity Verification Method<select value="NG" disabled className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm"><option value="NG">Nigerian Identity</option></select></label>
          <label className="block text-xs font-medium text-slate-700">Identity Type<select value={identityType} onChange={(e) => { setIdentityType(e.target.value as "bvn" | "nin"); setIdentifier(""); }} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm"><option value="bvn">BVN</option><option value="nin">NIN</option></select></label>
          <label className="block text-xs font-medium text-slate-700">{identityType.toUpperCase()}<input value={identifier} onChange={(e) => setIdentifier(e.target.value.replace(/\D/g, "").slice(0, 11))} inputMode="numeric" autoComplete="off" required minLength={11} maxLength={11} pattern="[0-9]{11}" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 text-sm tracking-widest outline-none" placeholder="e.g. 22234918239" /></label>
          {identityType === "bvn" && <p className="-mt-3 text-xs text-sky-700">Don’t know your BVN? Dial *565*0# from your registered phone number.</p>}
          <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-sky-500" /><span>I consent to PaySplit securely submitting my {identityType.toUpperCase()} to its identity verification provider to verify my identity, and to processing the result for compliance and account eligibility. I understand that the number is encrypted and masked in my account.</span></label>
          <p className="text-[11px] leading-4 text-slate-400">Your identity number is sent over an encrypted connection and is not displayed in your verification history. Verification is subject to provider availability and review.</p>
          <ActionFeedback error={error} message={message} />
          <div className="flex gap-3"><button type="button" onClick={() => setStep(1)} className="flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold">Back</button><button disabled={busy || !consent || identifier.length !== 11} className="flex-[2] rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Verifying…" : "Continue"}</button></div>
        </form>
        : <div className="space-y-5">
          <div><h3 className="text-sm font-semibold">Face Verification</h3><p className="mt-1 text-xs leading-5 text-slate-500">Keep your face within the frame, remove anything covering your face and follow the instructions. Your camera image is sent securely for face matching and is not stored by PaySplit.</p></div>
          {verification && <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">{verification.identity_type.toUpperCase()} {verification.identifier_masked} verified</p>}
          <div className="relative mx-auto aspect-[3/3.5] w-full max-w-[270px] overflow-hidden rounded-[48%] border-2 border-dashed border-sky-400 bg-slate-100">
            <video ref={videoRef} playsInline muted className={`h-full w-full object-cover ${cameraReady ? "block" : "hidden"}`} />
            {!cameraReady && <div className="flex h-full flex-col items-center justify-center px-8 text-center text-slate-400"><span className="text-6xl">◉</span><p className="mt-3 text-xs">Your camera preview will appear here</p></div>}
          </div>
          <p className="text-center text-base font-semibold">{cameraReady ? "Checking your Face" : "Position your face in the frame"}</p>
          <p className="text-center text-xs text-slate-500">Look directly at the camera. Use a well-lit area and keep your face unobstructed.</p>
          {cameraError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{cameraError}</p>}
          <ActionFeedback error={error} message={message} />
          {!cameraReady ? <button onClick={startCamera} className="w-full rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white">Enable Camera</button> : <div className="flex gap-3"><button onClick={() => { streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null; setCameraReady(false); }} className="flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold">Retake</button><button disabled={busy} onClick={captureAndVerify} className="flex-[2] rounded-xl bg-sky-500 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Verifying…" : "Take Shot"}</button></div>}
          <button type="button" onClick={() => setStep(2)} className="w-full py-1 text-xs text-slate-500 underline">Back to identity details</button>
        </div>}
      </div>
    </div>
  </section>;
}

function ActionFeedback({ error, message }: { error: string; message: string }) {
  if (error) return <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs leading-5 text-rose-700">{error}</p>;
  if (message) return <p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs leading-5 text-emerald-700">{message}</p>;
  return null;
}
