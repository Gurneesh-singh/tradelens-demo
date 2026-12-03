"use client";

import { FormEvent, useState, useTransition } from "react";
import { loginAction, registerAction } from "./auth-actions";

export function AuthScreen() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? "");
    const password = String(form.get("password") ?? "");
    const displayName = String(form.get("displayName") ?? "");
    startTransition(async () => {
      const result = mode === "login"
        ? await loginAction({ username, password })
        : await registerAction({ displayName, username, password });
      if (!result.ok) return setMessage(result.message);
      window.location.reload();
    });
  }

  return <main className="auth-page">
    <aside className="auth-rail">
      <div className="auth-wordmark"><span>TL</span><strong>TradeLens</strong></div>
      <div className="auth-rail-copy">
        <p>DECISION WORKSPACE</p>
        <h2>Trading records with the context kept intact.</h2>
        <span>Import broker activity, review each position and build a journal that stays useful after the trade is closed.</span>
      </div>
      <div className="auth-rail-ledger" aria-label="Workspace principles">
        <div><b>01</b><span><strong>Capture</strong><small>Manual and Groww activity</small></span></div>
        <div><b>02</b><span><strong>Review</strong><small>Evidence, outcomes and notes</small></span></div>
        <div><b>03</b><span><strong>Improve</strong><small>Patterns without invented data</small></span></div>
      </div>
      <small className="auth-rail-foot">LOCAL-FIRST PROTOTYPE · PRIVATE BY DEFAULT</small>
    </aside>
    <section className="auth-stage">
      <div className="auth-stage-label"><span className="status-dot" /> Secure local workspace</div>
      <div className="auth-card">
        <div className="auth-mobile-brand"><span>TL</span><strong>TradeLens</strong></div>
        <p className="eyebrow">ACCOUNT ACCESS</p>
        <h1>{mode === "login" ? "Welcome back" : "Create your workspace"}</h1>
        <p className="auth-intro">{mode === "login" ? "Sign in to continue to your trading journal." : "Start with separate Actual and Simulation accounts."}</p>
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setMessage(""); }}>Sign in</button>
          <button type="button" className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setMessage(""); }}>New account</button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {mode === "register" && <label>Name<input name="displayName" required minLength={2} maxLength={50} autoComplete="name" placeholder="How your name appears" /></label>}
          <label>Username<input name="username" required minLength={3} maxLength={30} autoCapitalize="none" autoComplete="username" placeholder="3–30 characters" /></label>
          <label>Password<input name="password" type="password" required minLength={6} maxLength={128} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="At least 6 characters" /></label>
          {message && <p className="auth-error" role="alert">{message}</p>}
          <button className="primary-action auth-submit" disabled={pending}>{pending ? "Please wait…" : mode === "login" ? "Sign in to TradeLens" : "Create account"}</button>
        </form>
        <p className="auth-note"><strong>Local account</strong><span>Password protected · Data remains on this TradeLens installation</span></p>
      </div>
    </section>
  </main>;
}
