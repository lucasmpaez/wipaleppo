// WIP – Edge Function "admin-users"
// Lets a COORDINATOR create logins (username + password) and reset passwords.
// Deploy: Supabase Dashboard → Edge Functions → Deploy a new function → Via editor →
//         paste this file (replace everything) → name it  admin-users  → Deploy.
//         Then in the function's Details/Settings turn OFF "Verify JWT":
//         this function checks the logged-in coordinator itself (below).
import { createClient } from "jsr:@supabase/supabase-js@2";

const EMAIL_DOMAIN = "wipaleppo.org"; // must match EMAIL_DOMAIN in docs/config.js

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const cleanUsername = (u: string) => (u || "").trim().toLowerCase();
const validUsername = (u: string) => /^[a-z0-9._-]{3,32}$/.test(u);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  // New projects: secret key from SUPABASE_SECRET_KEYS; older ones: SUPABASE_SERVICE_ROLE_KEY
  let secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  try { secret = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default || secret; } catch { /* keep fallback */ }
  if (!secret) return json({ error: "no_secret_key" }, 500);
  const admin = createClient(url, secret, {
    auth: { persistSession: false },
  });

  // 1. Who is calling? Must be a logged-in coordinator.
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return json({ error: "not_logged_in" }, 401);
  const { data: me } = await admin.from("profiles").select("role").eq("id", who.user.id).single();
  if (me?.role !== "coordinator") return json({ error: "coordinators_only" }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const action = body.action as string;

  // 2. Create a login
  if (action === "create_user") {
    const username = cleanUsername(body.username as string);
    const password = String(body.password || "");
    const full_name = String(body.full_name || "").trim();
    const role = body.role === "coordinator" ? "coordinator" : "beneficiary";
    const beneficiary_id = (body.beneficiary_id as string) || null;

    if (!validUsername(username)) return json({ error: "invalid_username" }, 400);
    if (password.length < 8) return json({ error: "password_too_short" }, 400);
    if (!full_name) return json({ error: "name_required" }, 400);

    const { data: taken } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
    if (taken) return json({ error: "username_taken" }, 409);

    const { data: created, error } = await admin.auth.admin.createUser({
      email: `${username}@${EMAIL_DOMAIN}`,
      password,
      email_confirm: true,
      user_metadata: { username, full_name },
    });
    if (error || !created.user) return json({ error: error?.message || "create_failed" }, 400);

    const uid = created.user.id;
    const { error: pErr } = await admin.from("profiles").insert({ id: uid, username, full_name, role });
    if (pErr) {
      await admin.auth.admin.deleteUser(uid);
      return json({ error: pErr.message }, 400);
    }
    if (beneficiary_id) {
      const { error: bErr } = await admin.from("beneficiaries").update({ user_id: uid }).eq("id", beneficiary_id);
      if (bErr) return json({ error: bErr.message, user_id: uid }, 400);
    }
    return json({ ok: true, user_id: uid, username });
  }

  // 3. Reset someone's password
  if (action === "reset_password") {
    const user_id = String(body.user_id || "");
    const password = String(body.password || "");
    if (password.length < 8) return json({ error: "password_too_short" }, 400);
    const { error } = await admin.auth.admin.updateUserById(user_id, { password });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: "unknown_action" }, 400);
});
