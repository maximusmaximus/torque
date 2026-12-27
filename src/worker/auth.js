// Google Identity Services ID token verifier + Turnstile guard (zero hardcoded secrets).
// Uses Google's tokeninfo endpoint on the Worker (server-side only; never trusts client claims).

export async function verifyGoogleIdToken(idToken, expectedClientId, fetchImpl = fetch) {
  if (!expectedClientId) {
    return { ok: false, configured: false, error: "GOOGLE_CLIENT_ID is not configured on this Worker." };
  }
  if (!idToken || typeof idToken !== "string") {
    return { ok: false, configured: true, error: "Missing Google ID token." };
  }
  const res = await fetchImpl(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  if (!res.ok) return { ok: false, configured: true, error: "Invalid Google ID token." };
  const data = await res.json();
  if (data.aud !== expectedClientId) return { ok: false, configured: true, error: "Token audience mismatch." };
  if (data.email_verified !== "true" && data.email_verified !== true) {
    return { ok: false, configured: true, error: "Google email not verified." };
  }
  return {
    ok: true,
    configured: true,
    user: { sub: data.sub, name: data.name || "", email: data.email || "", picture: data.picture || "" },
  };
}

export async function verifyTurnstile(token, secretKey, remoteIp = "", fetchImpl = fetch) {
  if (!secretKey) return { ok: true, configured: false, skipped: true };
  if (!token) return { ok: false, configured: true, error: "Missing Turnstile token." };
  const form = new URLSearchParams({ secret: secretKey, response: token });
  if (remoteIp) form.set("remoteip", remoteIp);
  const res = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  if (!res.ok) return { ok: false, configured: true, error: "Turnstile verification failed." };
  const out = await res.json();
  return { ok: Boolean(out.success), configured: true, codes: out["error-codes"] || [] };
}

export async function recordUsage(env, actorKind, event) {
  if (!env?.DB) return;
  const day = new Date().toISOString().slice(0, 10);
  try {
    await env.DB.prepare(
      "INSERT INTO usage_counters (day, actor_kind, event, count) VALUES (?, ?, ?, 1) ON CONFLICT(day, actor_kind, event) DO UPDATE SET count = count + 1"
    ).bind(day, actorKind, event).run();
  } catch {}
}
