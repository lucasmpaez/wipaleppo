// =====================================================================
//  WIP – Work in Progress · follow-up app
//  Plain JavaScript, no build step. Data + logins: Supabase.
// =====================================================================
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY, EMAIL_DOMAIN, PROGRAM_MONTHS, CURRENCY, MAX_VIDEO_MB } from "./config.js";
import { T, MONTHS, QUESTIONS, COST_KEYS } from "./i18n.js";

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const S = { profile: null, myBenef: null, lang: "ar" };
const view = () => document.getElementById("view");

// ---------------------------------------------------------------- helpers
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } }
S.lang = store("wip_lang") || "ar";

function t(key, vars = {}) {
  let s = (T[S.lang] && T[S.lang][key]) || T.en[key] || key;
  for (const [k, v] of Object.entries(vars)) s = s.replace("{" + k + "}", v);
  return s;
}
function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const num = (v) => { const n = parseFloat(String(v ?? "").replace(/,/g, "")); return isFinite(n) ? n : 0; };
const fmt = (n) => (n === null || n === undefined || n === "") ? "–" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
const money = (n) => (n === null || n === undefined) ? "–" : `${fmt(n)} ${CURRENCY}`;

// months are stored as "YYYY-MM-01"
const monthKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-01`; };
const thisMonth = () => monthKey(new Date());
function parseMonth(k) { const [y, m] = k.split("-").map(Number); return { y, m }; }
function addMonths(k, n) { const { y, m } = parseMonth(k); const d = new Date(y, m - 1 + n, 1); return monthKey(d); }
function monthsBetween(a, b) { const A = parseMonth(a), B = parseMonth(b); return (B.y - A.y) * 12 + (B.m - A.m); }
function monthLabel(k, short = false) {
  const { y, m } = parseMonth(k); const name = MONTHS[S.lang][m - 1];
  return short ? `${String(m).padStart(2, "0")}/${String(y).slice(2)}` : `${name} ${y}`;
}
function dateLabel(d) { if (!d) return t("never"); const [y, m, day] = String(d).slice(0, 10).split("-"); return `${day}/${m}/${y}`; }

function programInfo(b) {
  const start = monthKey(b.program_start_date + "T00:00:00");
  const total = b.program_months || PROGRAM_MONTHS;
  const idx = monthsBetween(start, thisMonth()) + 1;
  let state = "running"; if (idx < 1) state = "not_started"; else if (idx > total) state = "ended";
  return { start, total, idx, left: Math.max(0, total - idx), state, end: addMonths(start, total - 1) };
}
function programText(p) {
  if (p.state === "not_started") return t("not_started");
  if (p.state === "ended") return t("program_ended");
  return `${t("program_month", { n: p.idx, t: p.total })} · ${t("months_left", { n: p.left })}`;
}
function progressBar(p) {
  const pct = p.state === "ended" ? 100 : p.state === "not_started" ? 0 : Math.round((p.idx / p.total) * 100);
  return `<div class="progress" title="${pct}%"><span style="width:${pct}%"></span></div>`;
}

// Loan: like the overview sheet → remaining = loan − repaid, % = repaid ÷ loan
function loanInfo(b) {
  const loan = num(b.loan_amount), grant = num(b.grant_amount), repaid = num(b.amount_repaid);
  return { loan, grant, received: loan + grant, repaid, remaining: Math.max(0, loan - repaid), pct: loan > 0 ? repaid / loan : null };
}
// Arabic text when the app is in Arabic (falls back to English), and the reverse
const bName = (b) => (S.lang === "ar" ? b.business_name_ar || b.business_name : b.business_name || b.business_name_ar) || "";
const bDesc = (b) => (S.lang === "ar" ? b.business_description_ar || b.business_description : b.business_description || b.business_description_ar) || "";
const SECTOR_AR = { medical: "طبي", industry: "صناعي", agricultural: "زراعي", service: "خدمي", production: "إنتاجي", productive: "إنتاجي",
  recycling: "إعادة تدوير", "traditional profession": "مهنة تراثية" };
const AREA_AR = { "aleppo": "حلب", "aleppo countryside": "ريف حلب", "idlib": "إدلب" };
const trSector = (v) => (S.lang === "ar" && v && SECTOR_AR[v.trim().toLowerCase()]) || v || "";
const trArea = (v) => (S.lang === "ar" && v && AREA_AR[v.trim().toLowerCase()]) || v || "";
const pctText = (x) => x === null || x === undefined ? "–" : `${Math.round(x * 100)}%`;

// Calculation exactly like the Excel sales sheet, but with MONTHLY depreciation
export function calcReport(r) {
  const sales = (r.sales || []).reduce((s, x) => s + num(x.qty) * num(x.price), 0);
  const material = (r.sales || []).reduce((s, x) => s + num(x.qty) * num(x.unit_cost), 0);
  const dep = (r.assets || []).reduce((s, a) => s + (num(a.years) > 0 ? num(a.price) / (num(a.years) * 12) : 0), 0);
  const labour = (r.workers || []).reduce((s, w) => s + num(w.cost), 0);
  const fixed = COST_KEYS.reduce((s, k) => s + num((r.costs || {})[k]), 0);
  const totalCosts = material + dep + labour + fixed;
  return { sales, material, dep, labour, fixed, totalCosts, profit: sales - totalCosts };
}

function toast(msg, bad = false) {
  const el = document.createElement("div"); el.className = "toast" + (bad ? " bad" : ""); el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 3500);
}
function errMsg(e) { return (e && (t(e.message) !== e.message ? t(e.message) : e.message)) || t("error"); }
function loading() { view().innerHTML = `<p class="muted center">${t("loading")}</p>`; }
const isCoord = () => S.profile?.role === "coordinator";
const go = (h) => { location.hash = h; };

function modal(html, onMount) {
  const wrap = document.createElement("div"); wrap.className = "modal-bg";
  wrap.innerHTML = `<div class="modal">${html}</div>`;
  wrap.addEventListener("click", (e) => { if (e.target === wrap) wrap.remove(); });
  document.body.appendChild(wrap); onMount && onMount(wrap, () => wrap.remove()); return wrap;
}

function genPassword() {
  const c = "abcdefghjkmnpqrstuvwxyz23456789"; const a = new Uint32Array(10); crypto.getRandomValues(a);
  return Array.from(a, (x) => c[x % c.length]).join("");
}

async function callAdmin(body) {
  const { data, error } = await sb.functions.invoke("admin-users", { body });
  if (error) {
    let code = error.message;
    try { const j = await error.context.json(); code = j.error || code; } catch {}
    throw new Error(code);
  }
  return data;
}

// ------------------------------------------------------------- media
async function signUrls(paths) {
  if (!paths.length) return {};
  const { data } = await sb.storage.from("media").createSignedUrls(paths, 3600);
  const out = {}; (data || []).forEach((d) => { if (d.signedUrl) out[d.path] = d.signedUrl; }); return out;
}

async function compressImage(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.8));
    return blob && blob.size < file.size ? blob : file;
  } catch { return file; }
}

async function uploadFiles(files, { beneficiary_id, visit_id = null, report_id = null }, statusEl) {
  let done = 0;
  for (const file of files) {
    const isVideo = file.type.startsWith("video/");
    if (isVideo && file.size > MAX_VIDEO_MB * 1024 * 1024) { toast(t("video_too_big", { n: MAX_VIDEO_MB }) + ` (${file.name})`, true); continue; }
    if (statusEl) statusEl.textContent = `${t("uploading")} ${done + 1}/${files.length}`;
    const blob = isVideo ? file : await compressImage(file);
    const ext = isVideo ? (file.name.split(".").pop() || "mp4").toLowerCase() : (blob.type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() || "jpg").toLowerCase());
    const path = `${beneficiary_id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const up = await sb.storage.from("media").upload(path, blob, { contentType: blob.type || file.type });
    if (up.error) { toast(up.error.message, true); continue; }
    const ins = await sb.from("media").insert({ beneficiary_id, visit_id, report_id, path, kind: isVideo ? "video" : "image", uploaded_by: S.profile.id });
    if (ins.error) toast(ins.error.message, true);
    done++;
  }
  if (statusEl) statusEl.textContent = "";
  return done;
}

async function galleryHTML(items, { canDelete = false, quiet = false } = {}) {
  if (!items.length) return quiet ? "" : `<p class="muted">${t("no_media")}</p>`;
  const urls = await signUrls(items.map((m) => m.path));
  return `<div class="gallery">${items.map((m) => {
    const u = urls[m.path]; if (!u) return "";
    const del = canDelete ? `<button class="del-media" data-id="${esc(m.id)}" data-path="${esc(m.path)}" title="${t("delete")}">×</button>` : "";
    return m.kind === "video"
      ? `<div class="gitem"><video src="${esc(u)}" preload="metadata" data-full="${esc(u)}" data-kind="video" muted playsinline></video><span class="play">▶</span>${del}</div>`
      : `<div class="gitem"><img src="${esc(u)}" loading="lazy" data-full="${esc(u)}" data-kind="image" alt="">${del}</div>`;
  }).join("")}</div>`;
}
function bindGallery(root, onChange) {
  root.querySelectorAll(".gitem img, .gitem video, .gitem .play").forEach((el) => el.addEventListener("click", () => {
    const m = el.closest(".gitem").querySelector("[data-full]");
    const html = m.dataset.kind === "video"
      ? `<video src="${esc(m.dataset.full)}" controls autoplay playsinline class="full"></video>`
      : `<img src="${esc(m.dataset.full)}" class="full" alt="">`;
    modal(`${html}<p class="center"><a href="${esc(m.dataset.full)}" target="_blank" rel="noopener">⤓</a></p>`);
  }));
  root.querySelectorAll(".del-media").forEach((b) => b.addEventListener("click", async (e) => {
    e.stopPropagation(); if (!confirm(t("confirm_delete"))) return;
    await sb.storage.from("media").remove([b.dataset.path]);
    const { error } = await sb.from("media").delete().eq("id", b.dataset.id);
    if (error) toast(error.message, true); else onChange && onChange();
  }));
}

// ------------------------------------------------------------- layout
function renderShell() {
  document.documentElement.lang = S.lang; document.documentElement.dir = S.lang === "ar" ? "rtl" : "ltr";
  const nav = isCoord()
    ? `<a href="#/">${t("beneficiaries")}</a><a href="#/summary">${t("summary")}</a><a href="#/team">${t("team")}</a>`
    : "";
  document.getElementById("app").innerHTML = `
    <header class="top">
      <a class="brand" href="#/">WIP</a>
      <nav>${nav}</nav>
      <div class="right">
        <button class="ghost" id="install" hidden>⤓ ${t("install_app")}</button>
        <button class="ghost" id="lang">${S.lang === "ar" ? "EN" : "عربي"}</button>
        ${S.profile ? `<button class="ghost" id="pw" title="${t("change_my_password")}">🔑</button><button class="ghost" id="out">${t("logout")}</button>` : ""}
      </div>
    </header>
    <main id="view"></main>`;
  document.getElementById("lang").onclick = () => { S.lang = S.lang === "ar" ? "en" : "ar"; store("wip_lang", S.lang); renderShell(); route(); };
  const out = document.getElementById("out"); if (out) out.onclick = async () => { await sb.auth.signOut(); S.profile = null; S.myBenef = null; go("#/"); renderShell(); route(); };
  const pw = document.getElementById("pw"); if (pw) pw.onclick = changeMyPassword;
  setupInstallButton();
  document.querySelectorAll("header nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === (location.hash || "#/").split("?")[0]));
}

// ------------------------------------------------------------- install as app
let installPrompt = null;
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; setupInstallButton(); });
window.addEventListener("appinstalled", () => { installPrompt = null; setupInstallButton(); });

function setupInstallButton() {
  const b = document.getElementById("install"); if (!b) return;
  b.hidden = isStandalone() || !(installPrompt || isIOS());
  b.onclick = async () => {
    if (installPrompt) { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; setupInstallButton(); return; }
    modal(`<h3>${t("install_app")}</h3><p>${t("install_ios")}</p><div class="row"><button id="ok">OK</button></div>`,
      (w, close) => { w.querySelector("#ok").onclick = close; });
  };
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

function changeMyPassword() {
  modal(`<h3>${t("change_my_password")}</h3>
    <label>${t("new_password")}<input type="password" id="np" minlength="8" autocomplete="new-password"></label>
    <div class="row"><button id="ok">${t("save")}</button><button class="ghost" id="cx">${t("cancel")}</button></div>`,
  (w, close) => {
    w.querySelector("#cx").onclick = close;
    w.querySelector("#ok").onclick = async () => {
      const p = w.querySelector("#np").value; if (p.length < 8) return toast(t("password_too_short"), true);
      const { error } = await sb.auth.updateUser({ password: p });
      if (error) toast(error.message, true); else { toast(t("password_changed")); close(); }
    };
  });
}

// ------------------------------------------------------------- login
function renderLogin() {
  view().innerHTML = `
    <form class="card login" id="lf">
      <h1>${t("app_name")}</h1>
      <label>${t("username")}<input id="u" autocomplete="username" autocapitalize="none" required></label>
      <label>${t("password")}<input id="p" type="password" autocomplete="current-password" required></label>
      <button type="submit">${t("login")}</button>
      <p class="bad-text" id="le"></p>
    </form>`;
  document.getElementById("lf").onsubmit = async (e) => {
    e.preventDefault();
    const u = document.getElementById("u").value.trim().toLowerCase();
    const { error } = await sb.auth.signInWithPassword({ email: `${u}@${EMAIL_DOMAIN}`, password: document.getElementById("p").value });
    if (error) { document.getElementById("le").textContent = t("login_failed"); return; }
    await loadProfile(); renderShell(); route();
  };
}

async function loadProfile() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) { S.profile = null; return; }
  const { data } = await sb.from("profiles").select("*").eq("id", user.id).single();
  S.profile = data || null;
  if (S.profile?.role === "beneficiary") {
    const { data: b } = await sb.from("beneficiaries").select("*").eq("user_id", user.id).maybeSingle();
    S.myBenef = b;
    if (!store("wip_lang")) S.lang = "ar";
  }
}

// ------------------------------------------------------------- router
async function route() {
  if (!S.profile) { renderShell(); return renderLogin(); }
  const parts = (location.hash.replace(/^#\/?/, "").split("?")[0] || "").split("/").filter(Boolean);
  document.querySelectorAll("header nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#/" + parts.join("/") || (a.getAttribute("href") === "#/" && !parts.length)));
  document.querySelectorAll(".modal-bg").forEach((m) => m.remove());
  window.scrollTo(0, 0); loading();
  try {
    if (isCoord()) {
      if (!parts.length) return await viewList();
      if (parts[0] === "summary") return await viewSummary();
      if (parts[0] === "team") return await viewTeam();
      if (parts[0] === "new") return await viewBenefForm(null);
      if (parts[0] === "b" && parts[1]) {
        if (parts[2] === "edit") return await viewBenefForm(parts[1]);
        if (parts[2] === "visit") return await viewVisitForm(parts[1]);
        if (parts[2] === "r" && parts[3]) return await viewReport(parts[1], parts[3]);
        return await viewBenef(parts[1], parts[2] || "visits");
      }
      return go("#/");
    }
    if (!S.myBenef) { view().innerHTML = `<p class="card">${t("error")}: no business linked to this login.</p>`; return; }
    if (parts[0] === "r" && parts[1]) return await viewReport(S.myBenef.id, parts[1]);
    return await viewMyHome();
  } catch (e) { console.error(e); view().innerHTML = `<p class="card bad-text">${esc(errMsg(e))}</p>`; }
}

// ============================================================ COORDINATOR
let listState = { q: "", filter: "active", edition: "" };

async function viewList() {
  const [{ data: rows, error }, { data: cur }] = await Promise.all([
    sb.from("beneficiary_overview").select("*").order("owner_name"),
    sb.from("monthly_reports").select("beneficiary_id,status").eq("month", thisMonth()),
  ]);
  if (error) throw error;
  const curMap = {}; (cur || []).forEach((r) => { curMap[r.beneficiary_id] = r.status; });
  const filters = ["active", "missing", "ending", "ended", "all"];
  const editions = [...new Set(rows.map((b) => b.edition).filter(Boolean))].sort();

  view().innerHTML = `
    <div class="bar">
      <h2>${t("beneficiaries")} <span class="muted">(${rows.length})</span></h2>
      <a class="btn" href="#/new">${t("add_beneficiary")}</a>
    </div>
    <div class="row search-row">
      <input id="q" class="search" placeholder="${t("search")}" value="${esc(listState.q)}">
      ${editions.length ? `<select id="ed"><option value="">${t("all_editions")}</option>${editions.map((e) => `<option ${listState.edition === e ? "selected" : ""}>${esc(e)}</option>`).join("")}</select>` : ""}
    </div>
    <div class="chips">${filters.map((f) => `<button class="chip ${listState.filter === f ? "on" : ""}" data-f="${f}">${t("filter_" + f)}</button>`).join("")}</div>
    <div id="list"></div>`;

  const draw = () => {
    const q = listState.q.toLowerCase();
    const shown = rows.filter((b) => {
      const p = programInfo(b);
      const text = `${b.owner_name} ${b.business_name || ""} ${b.business_description || ""} ${b.business_name_ar || ""} ${b.business_description_ar || ""} ${b.area || ""} ${b.sector || ""} ${trSector(b.sector)} ${b.geographic_area || ""} ${trArea(b.geographic_area)}`.toLowerCase();
      if (q && !text.includes(q)) return false;
      if (listState.edition && b.edition !== listState.edition) return false;
      switch (listState.filter) {
        case "active": return b.active && p.state !== "ended";
        case "missing": return b.active && p.state === "running" && curMap[b.id] !== "submitted";
        case "ending": return b.active && p.state === "running" && p.left <= 3;
        case "ended": return p.state === "ended" || !b.active;
        default: return true;
      }
    });
    document.getElementById("list").innerHTML = shown.length ? shown.map((b) => {
      const p = programInfo(b); const st = curMap[b.id] || "missing"; const L = loanInfo(b);
      return `<a class="card item" href="#/b/${esc(b.id)}">
        <div class="item-head">
          <div><strong>${esc(b.owner_name)}</strong> ${b.edition ? `<span class="badge grey">${esc(b.edition)}</span>` : ""}${b.active ? "" : ` <span class="badge grey">✕</span>`}
            <div class="muted small">${esc(bName(b) || bDesc(b))}${b.sector ? " · " + esc(trSector(b.sector)) : ""}${b.geographic_area ? " · " + esc(trArea(b.geographic_area)) : ""}</div></div>
          <span class="badge st-${st}">${t("st_" + st)}</span>
        </div>
        <div class="small">${programText(p)}</div>${progressBar(p)}
        <div class="stats small">
          <span>👣 ${t("visits")}: <b>${b.visit_count}</b></span>
          <span>${t("last_visit")}: <b>${dateLabel(b.last_visit)}</b></span>
          <span>📷 ${b.media_count}</span>
          <span>${t("last_profit")}: <b>${money(b.last_profit)}</b></span>
          ${L.loan > 0 ? `<span>${t("repayment_pct")}: <b>${pctText(L.pct)}</b> <span class="muted">(${t("amount_remaining")}: ${fmt(L.remaining)})</span></span>` : ""}
        </div></a>`;
    }).join("") : `<p class="muted center">—</p>`;
  };
  draw();
  document.getElementById("q").oninput = (e) => { listState.q = e.target.value; draw(); };
  const ed = document.getElementById("ed"); if (ed) ed.onchange = () => { listState.edition = ed.value; draw(); };
  view().querySelectorAll(".chip").forEach((c) => c.onclick = () => {
    listState.filter = c.dataset.f; view().querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c)); draw();
  });
}

function timelineHTML(b, reports, linkBase) {
  const p = programInfo(b); const map = {}; reports.forEach((r) => { map[r.month] = r.status; });
  let cells = "";
  for (let i = 0; i < p.total; i++) {
    const m = addMonths(p.start, i);
    const future = monthsBetween(m, thisMonth()) < 0;
    const st = map[m] || (future ? "future" : "missing");
    const inner = `<span class="n">${i + 1}</span><span class="m">${esc(monthLabel(m, true))}</span>`;
    cells += future ? `<div class="tl st-${st}">${inner}</div>` : `<a class="tl st-${st}" href="${linkBase}${m}">${inner}</a>`;
  }
  return `<div class="timeline">${cells}</div>
    <div class="legend small"><span class="tl-dot st-submitted"></span>${t("st_submitted")} <span class="tl-dot st-draft"></span>${t("st_draft")} <span class="tl-dot st-missing"></span>${t("st_missing")}</div>`;
}

async function viewBenef(id, tab) {
  const [{ data: b, error }, { data: reports }, { data: visits }, { data: media }] = await Promise.all([
    sb.from("beneficiary_overview").select("*").eq("id", id).single(),
    sb.from("monthly_reports").select("id,month,status,total_sales,total_costs,profit,submitted_at").eq("beneficiary_id", id).order("month", { ascending: false }),
    sb.from("visits").select("*").eq("beneficiary_id", id).order("visit_date", { ascending: false }),
    sb.from("media").select("*").eq("beneficiary_id", id).order("created_at", { ascending: false }),
  ]);
  if (error) throw error;
  const p = programInfo(b); const L = loanInfo(b);
  const tabs = ["visits", "reports", "loan", "media", "profile"];

  view().innerHTML = `
    <a href="#/" class="back">← ${t("beneficiaries")}</a>
    <div class="card">
      <div class="bar">
        <div><h2>${esc(b.owner_name)} ${b.edition ? `<span class="badge grey">${esc(b.edition)}</span>` : ""}</h2><div class="muted"><b>${esc(bName(b))}</b>${bDesc(b) ? " · " + esc(bDesc(b)) : ""}</div></div>
        <div class="row">
          <a class="btn" href="#/b/${esc(id)}/visit">${t("new_visit")}</a>
          <a class="btn ghost" href="#/b/${esc(id)}/edit">${t("edit")}</a>
        </div>
      </div>
      <div class="kpis">
        <div><b>${programText(p)}</b>${progressBar(p)}<span class="muted small">${monthLabel(p.start)} → ${monthLabel(p.end)}</span></div>
        <div><span class="muted small">${t("visits")}</span><b class="big">${b.visit_count}</b><span class="small">${t("last_visit")}: ${dateLabel(b.last_visit)}</span></div>
        <div><span class="muted small">${t("reports")}</span><b class="big">${b.reports_submitted}</b><span class="small">${t("last_profit")}: ${money(b.last_profit)}</span></div>
        <div><span class="muted small">${t("amount_received")}: ${fmt(L.received)}</span>
          ${L.loan > 0 ? `<b class="big">${pctText(L.pct)}</b><div class="progress"><span style="width:${Math.min(100, Math.round((L.pct || 0) * 100))}%"></span></div>
          <span class="small">${t("amount_remaining")}: ${money(L.remaining)}</span>` : `<b class="big">–</b>`}</div>
      </div>
      <h3>${t("timeline", { n: p.total })}</h3>
      ${timelineHTML(b, reports || [], `#/b/${id}/r/`)}
    </div>
    <div class="tabs">${tabs.map((x) => `<a class="tab ${x === tab ? "on" : ""}" href="#/b/${esc(id)}/${x}">${t(x === "visits" ? "visits" : x)}${x === "media" ? ` (${media.length})` : x === "visits" ? ` (${visits.length})` : ""}</a>`).join("")}</div>
    <div id="tabbody" class="card"></div>`;
  const body = document.getElementById("tabbody");
  const reload = () => viewBenef(id, tab);

  if (tab === "visits") {
    if (!visits.length) { body.innerHTML = `<p class="muted">${t("no_visits")}</p>`; return; }
    body.innerHTML = (await Promise.all(visits.map(async (v) => `
      <div class="visit">
        <div class="bar"><strong>📅 ${dateLabel(v.visit_date)}</strong><span class="muted small">${t("coach")}: ${esc(v.coach_name || "")}</span>
          <button class="ghost small del-visit" data-id="${esc(v.id)}">${t("delete")}</button></div>
        ${visitText(v)}
        ${await galleryHTML(media.filter((m) => m.visit_id === v.id), { canDelete: true, quiet: true })}
      </div>`))).join("");
    bindGallery(body, reload);
    body.querySelectorAll(".del-visit").forEach((btn) => btn.onclick = async () => {
      if (!confirm(t("confirm_delete"))) return;
      const paths = media.filter((m) => m.visit_id === btn.dataset.id).map((m) => m.path);
      if (paths.length) await sb.storage.from("media").remove(paths);
      const { error } = await sb.from("visits").delete().eq("id", btn.dataset.id);
      if (error) toast(error.message, true); else reload();
    });
  }

  if (tab === "reports") {
    body.innerHTML = reports.length ? `<div class="scroll"><table>
      <thead><tr><th>${t("month")}</th><th></th><th>${t("total_sales")}</th><th>${t("total_costs")}</th><th>${t("profit")}</th></tr></thead>
      <tbody>${reports.map((r) => `<tr class="click" data-m="${esc(r.month)}">
        <td>${monthLabel(r.month)}</td><td><span class="badge st-${r.status}">${t("st_" + r.status)}</span></td>
        <td>${fmt(r.total_sales)}</td><td>${fmt(r.total_costs)}</td><td class="${r.profit < 0 ? "bad-text" : ""}"><b>${fmt(r.profit)}</b></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muted">${t("no_reports")}</p>`;
    body.querySelectorAll("tr.click").forEach((tr) => tr.onclick = () => go(`#/b/${id}/r/${tr.dataset.m}`));
  }

  if (tab === "loan") {
    const { data: pays, error: pe } = await sb.from("repayments").select("*").eq("beneficiary_id", id).order("paid_on", { ascending: false });
    if (pe) throw pe;
    body.innerHTML = `
      <div class="results">
        <div><span>${t("loan_amount")}</span><b>${fmt(L.loan)}</b></div>
        <div><span>${t("grant_amount")}</span><b>${fmt(L.grant)}</b></div>
        <div><span>${t("amount_repaid")}</span><b>${fmt(L.repaid)}</b></div>
        <div><span>${t("amount_remaining")}</span><b>${fmt(L.remaining)}</b></div>
        <div><span>${t("repayment_pct")}</span><b>${pctText(L.pct)}</b></div>
      </div>
      <form id="payf" class="row pay-form">
        <label>${t("paid_on")}<input type="date" id="pd" value="${new Date().toISOString().slice(0, 10)}" required></label>
        <label>${t("amount")} (${CURRENCY})<input type="number" id="pa" min="1" step="any" inputmode="decimal" required></label>
        <label class="grow">${t("note")}<input id="pnote"></label>
        <button type="submit">${t("add_repayment")}</button>
      </form>
      ${pays.length ? `<div class="scroll"><table><thead><tr><th>${t("paid_on")}</th><th>${t("amount")}</th><th>${t("note")}</th><th></th></tr></thead>
        <tbody>${pays.map((x) => `<tr><td>${dateLabel(x.paid_on)}</td><td><b>${fmt(x.amount)}</b></td><td>${esc(x.note || "")}</td>
        <td><button class="ghost small del-pay" data-id="${esc(x.id)}">${t("delete")}</button></td></tr>`).join("")}</tbody></table></div>`
        : `<p class="muted">${t("no_repayments")}</p>`}`;
    body.querySelector("#payf").onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.from("repayments").insert({ beneficiary_id: id, paid_on: body.querySelector("#pd").value,
        amount: num(body.querySelector("#pa").value), note: body.querySelector("#pnote").value || null, recorded_by: S.profile.id });
      if (error) toast(error.message, true); else { toast(t("saved")); reload(); }
    };
    body.querySelectorAll(".del-pay").forEach((btn) => btn.onclick = async () => {
      if (!confirm(t("confirm_delete"))) return;
      const { error } = await sb.from("repayments").delete().eq("id", btn.dataset.id);
      if (error) toast(error.message, true); else reload();
    });
  }

  if (tab === "media") {
    body.innerHTML = `<label class="btn file">${t("add_files")}<input type="file" id="mf" accept="image/*,video/*" multiple hidden></label>
      <span class="muted small" id="ms"></span>${await galleryHTML(media, { canDelete: true })}`;
    bindGallery(body, reload);
    body.querySelector("#mf").onchange = async (e) => { await uploadFiles([...e.target.files], { beneficiary_id: id }, body.querySelector("#ms")); reload(); };
  }

  if (tab === "profile") {
    const { data: note } = await sb.from("private_notes").select("notes").eq("beneficiary_id", id).maybeSingle();
    const f = (k, v) => `<div><span class="muted small">${t(k)}</span><div>${v === undefined || v === null || v === "" ? "–" : esc(v)}</div></div>`;
    body.innerHTML = `<div class="grid2">
      ${f("edition", b.edition)}${f("city", b.city)}
      ${f("owner_name", b.owner_name)}${f("phone", b.phone)}${f("marital_status", b.marital_status ? t(b.marital_status) : "")}${f("governorate", b.governorate)}${f("area", b.area)}${f("district", b.district)}${f("address", b.address)}
      ${f("business_name", bName(b))}${f("business_description", bDesc(b))}
      ${f("sector", trSector(b.sector))}${f("geographic_area", trArea(b.geographic_area))}${f("employees", b.employees)}
      ${f("income_12m", b.income_12m != null ? money(b.income_12m) : "")}${f("profit_12m", b.profit_12m != null ? money(b.profit_12m) : "")}
      ${f("is_breadwinner", b.is_breadwinner === null ? "" : t(b.is_breadwinner ? "yes" : "no"))}${f("dependents", b.dependents)}
      ${f("business_start_date", b.business_start_date && dateLabel(b.business_start_date))}${f("program_start_date", dateLabel(b.program_start_date))}
      ${f("loan_amount", b.loan_amount != null ? money(b.loan_amount) : "")}${f("grant_amount", b.grant_amount != null ? money(b.grant_amount) : "")}${f("username", b.username || t("no_login"))}
    </div>
    <label>${t("private_notes")}<textarea id="pn" rows="4">${esc(note?.notes || "")}</textarea></label>
    <button id="pns">${t("save")}</button>`;
    body.querySelector("#pns").onclick = async () => {
      const { error } = await sb.from("private_notes").upsert({ beneficiary_id: id, notes: body.querySelector("#pn").value, updated_at: new Date().toISOString() });
      error ? toast(error.message, true) : toast(t("saved"));
    };
  }
}

function visitText(v) {
  return `${v.notes ? `<p class="pre">${esc(v.notes)}</p>` : ""}
    ${v.challenges ? `<p class="pre"><b>${t("challenges_v")}:</b> ${esc(v.challenges)}</p>` : ""}
    ${v.suggestions ? `<p class="pre"><b>${t("suggestions_v")}:</b> ${esc(v.suggestions)}</p>` : ""}`;
}

async function viewVisitForm(id) {
  const { data: b, error } = await sb.from("beneficiaries").select("id,owner_name").eq("id", id).single();
  if (error) throw error;
  view().innerHTML = `
    <a href="#/b/${esc(id)}" class="back">← ${esc(b.owner_name)}</a>
    <form class="card" id="vf">
      <h2>${t("new_visit")} – ${esc(b.owner_name)}</h2>
      <div class="grid2">
        <label>${t("visit_date")}<input type="date" id="vd" value="${new Date().toISOString().slice(0, 10)}" required></label>
        <label>${t("coach")}<input id="vc" value="${esc(S.profile.full_name)}"></label>
      </div>
      <label>${t("coach_notes")}<textarea id="vn" rows="4"></textarea></label>
      <label>${t("challenges_v")}<textarea id="vch" rows="3"></textarea></label>
      <label>${t("suggestions_v")}<textarea id="vsu" rows="3"></textarea></label>
      <label class="btn ghost file">📷 ${t("add_files")}<input type="file" id="vfiles" accept="image/*,video/*" multiple hidden></label>
      <span class="small muted" id="vsel"></span>
      <div class="row"><button type="submit" id="vsave">${t("save")}</button><span class="muted small" id="vst"></span></div>
    </form>`;
  const fi = document.getElementById("vfiles");
  fi.onchange = () => { document.getElementById("vsel").textContent = fi.files.length ? `${fi.files.length} ✓` : ""; };
  document.getElementById("vf").onsubmit = async (e) => {
    e.preventDefault(); document.getElementById("vsave").disabled = true;
    const { data: v, error } = await sb.from("visits").insert({
      beneficiary_id: id, visit_date: document.getElementById("vd").value, coach_id: S.profile.id,
      coach_name: document.getElementById("vc").value, notes: document.getElementById("vn").value,
      challenges: document.getElementById("vch").value || null, suggestions: document.getElementById("vsu").value || null,
    }).select().single();
    if (error) { toast(error.message, true); document.getElementById("vsave").disabled = false; return; }
    if (fi.files.length) await uploadFiles([...fi.files], { beneficiary_id: id, visit_id: v.id }, document.getElementById("vst"));
    toast(t("saved")); go(`#/b/${id}/visits`);
  };
}

async function viewBenefForm(id) {
  let b = { program_start_date: new Date().toISOString().slice(0, 10), active: true, program_months: PROGRAM_MONTHS, city: "Aleppo" };
  if (id) { const r = await sb.from("beneficiary_overview").select("*").eq("id", id).single(); if (r.error) throw r.error; b = r.data; }
  const inp = (k, type = "text", extra = "") => `<label>${t(k)}<input name="${k}" type="${type}" value="${esc(b[k] ?? "")}" ${extra}></label>`;
  view().innerHTML = `
    <a href="${id ? "#/b/" + esc(id) : "#/"}" class="back">← ${t("back")}</a>
    <form class="card" id="bf">
      <h2>${id ? esc(b.owner_name) : t("add_beneficiary").replace("+ ", "")}</h2>
      <div class="grid2">
        ${inp("edition", "text", 'placeholder="A3" list="dl-ed"')}${inp("city")}
        ${inp("owner_name", "text", "required")}${inp("phone", "tel")}
        <label>${t("marital_status")}<select name="marital_status"><option value=""></option>
          ${["single", "married", "widowed", "divorced"].map((o) => `<option value="${o}" ${b.marital_status === o ? "selected" : ""}>${t(o)}</option>`).join("")}</select></label>
        ${inp("sector", "text", 'list="dl-sector"')}${inp("geographic_area", "text", 'list="dl-area"')}
        ${inp("governorate")}${inp("area")}${inp("district")}${inp("address")}
        ${inp("business_name")}${inp("business_name_ar", "text", 'dir="rtl"')}
        <label>${t("business_start_date")}<input name="business_start_date" type="date" value="${esc(b.business_start_date || "")}"></label>
      </div>
      <label>${t("business_description")}<textarea name="business_description" rows="2">${esc(b.business_description || "")}</textarea></label>
      <label>${t("business_description_ar")}<textarea name="business_description_ar" rows="2" dir="rtl">${esc(b.business_description_ar || "")}</textarea></label>
      <div class="grid2">
        <label>${t("is_breadwinner")}<select name="is_breadwinner"><option value=""></option>
          <option value="true" ${b.is_breadwinner === true ? "selected" : ""}>${t("yes")}</option>
          <option value="false" ${b.is_breadwinner === false ? "selected" : ""}>${t("no")}</option></select></label>
        ${inp("dependents", "number", 'min="0"')}${inp("employees", "number", 'min="0"')}
        <label><b>${t("program_start_date")}</b><input name="program_start_date" type="date" value="${esc(b.program_start_date || "")}" required></label>
        ${inp("program_months", "number", 'min="1" max="120" required')}
        ${inp("loan_amount", "number", 'min="0"')}${inp("grant_amount", "number", 'min="0"')}
        <label class="check"><input type="checkbox" name="active" ${b.active ? "checked" : ""}> ${t("active")}</label>
      </div>
      <fieldset><legend>${t("login_section")}</legend>
        ${b.user_id
          ? `<p>${t("username")}: <b>${esc(b.username)}</b></p>
             <div class="row"><input id="rp" placeholder="${t("new_password")}" value="${genPassword()}"><button type="button" id="rpb" class="ghost">${t("reset_password")}</button></div>`
          : `<div class="grid2">
               <label>${t("username")}<input id="un" autocapitalize="none" placeholder="e.g. ahmad.k"></label>
               <label>${t("temp_password")}<input id="up" value="${genPassword()}"></label></div>
             <p class="muted small">${t("invalid_username")}</p>`}
      </fieldset>
      <div class="row"><button type="submit" id="bsave">${t("save")}</button></div>
      <datalist id="dl-ed"><option>A2</option><option>A3</option><option>A4</option></datalist>
      <datalist id="dl-sector">${["Medical", "industry", "agricultural", "service", "production", "Recycling", "Traditional profession"].map((x) => `<option>${x}</option>`).join("")}</datalist>
      <datalist id="dl-area"><option>Aleppo</option><option>Aleppo countryside</option><option>Idlib</option></datalist>
    </form>`;

  const form = document.getElementById("bf");
  const rpb = document.getElementById("rpb");
  if (rpb) rpb.onclick = async () => {
    try { await callAdmin({ action: "reset_password", user_id: b.user_id, password: document.getElementById("rp").value });
      showCredentials(b.username, document.getElementById("rp").value);
    } catch (e) { toast(errMsg(e), true); }
  };

  form.onsubmit = async (e) => {
    e.preventDefault(); document.getElementById("bsave").disabled = true;
    const fd = new FormData(form);
    const rec = {};
    ["edition", "city", "owner_name", "phone", "marital_status", "sector", "geographic_area", "governorate", "area", "district", "address", "business_name", "business_description", "business_name_ar", "business_description_ar"].forEach((k) => rec[k] = (fd.get(k) || "").trim() || null);
    rec.business_start_date = fd.get("business_start_date") || null;
    rec.program_start_date = fd.get("program_start_date");
    rec.program_months = parseInt(fd.get("program_months"), 10) || PROGRAM_MONTHS;
    rec.is_breadwinner = fd.get("is_breadwinner") === "" ? null : fd.get("is_breadwinner") === "true";
    rec.dependents = fd.get("dependents") === "" ? null : parseInt(fd.get("dependents"), 10);
    rec.employees = fd.get("employees") === "" ? null : parseInt(fd.get("employees"), 10);
    rec.loan_amount = fd.get("loan_amount") === "" ? null : num(fd.get("loan_amount"));
    rec.grant_amount = fd.get("grant_amount") === "" ? null : num(fd.get("grant_amount"));
    rec.active = !!fd.get("active");

    const res = id ? await sb.from("beneficiaries").update(rec).eq("id", id).select().single()
                   : await sb.from("beneficiaries").insert(rec).select().single();
    if (res.error) { toast(res.error.message, true); document.getElementById("bsave").disabled = false; return; }
    const bid = res.data.id;

    const un = document.getElementById("un");
    if (un && un.value.trim()) {
      const username = un.value.trim().toLowerCase(), password = document.getElementById("up").value;
      try {
        await callAdmin({ action: "create_user", username, password, full_name: rec.owner_name, role: "beneficiary", beneficiary_id: bid });
        showCredentials(username, password, () => go(`#/b/${bid}`)); return;
      } catch (err) {
        toast(errMsg(err), true);
        if (!id) { go(`#/b/${bid}/edit`); return; }
        document.getElementById("bsave").disabled = false; return;
      }
    }
    toast(t("saved")); go(`#/b/${bid}`);
  };
}

function showCredentials(username, password, after) {
  modal(`<h3>${t("credentials_title")}</h3>
    <pre class="cred">${t("username")}: ${esc(username)}\n${t("password")}: ${esc(password)}\n${esc(location.origin + location.pathname)}</pre>
    <div class="row"><button id="cp">⧉ Copy</button><button class="ghost" id="ok">OK</button></div>`, (w, close) => {
    w.querySelector("#cp").onclick = () => { try { navigator.clipboard.writeText(w.querySelector(".cred").textContent); toast("✓"); } catch {} };
    w.querySelector("#ok").onclick = () => { close(); after && after(); };
  });
}

async function viewTeam() {
  const { data, error } = await sb.from("profiles").select("*").eq("role", "coordinator").order("full_name");
  if (error) throw error;
  view().innerHTML = `
    <div class="card"><h2>${t("coordinators")}</h2>
      <ul class="plain">${data.map((p) => `<li><b>${esc(p.full_name)}</b> <span class="muted">(${esc(p.username)})</span>
        ${p.id !== S.profile.id ? `<button class="ghost small rp" data-id="${esc(p.id)}" data-u="${esc(p.username)}">${t("reset_password")}</button>` : ""}</li>`).join("")}</ul>
    </div>
    <form class="card" id="cf"><h3>${t("add_coordinator")}</h3>
      <div class="grid2">
        <label>${t("full_name")}<input id="cn" required></label>
        <label>${t("username")}<input id="cu" required autocapitalize="none"></label>
        <label>${t("temp_password")}<input id="cpw" value="${genPassword()}" required></label>
      </div>
      <button type="submit">${t("save")}</button></form>`;
  view().querySelectorAll(".rp").forEach((b) => b.onclick = async () => {
    const pw = genPassword();
    try { await callAdmin({ action: "reset_password", user_id: b.dataset.id, password: pw }); showCredentials(b.dataset.u, pw); }
    catch (e) { toast(errMsg(e), true); }
  });
  document.getElementById("cf").onsubmit = async (e) => {
    e.preventDefault();
    const username = document.getElementById("cu").value.trim().toLowerCase(), password = document.getElementById("cpw").value;
    try {
      await callAdmin({ action: "create_user", username, password, full_name: document.getElementById("cn").value.trim(), role: "coordinator" });
      showCredentials(username, password, () => viewTeam());
    } catch (err) { toast(errMsg(err), true); }
  };
}

// ---------------------------------------------------------- summary/export
async function viewSummary() {
  const [{ data: benefs, error }, { data: reports }] = await Promise.all([
    sb.from("beneficiary_overview").select("*").order("owner_name"),
    sb.from("monthly_reports").select("beneficiary_id,month,status,total_sales,total_costs,profit,answers").eq("status", "submitted").order("month"),
  ]);
  if (error) throw error;
  const active = benefs.filter((b) => b.active && programInfo(b).state !== "ended");
  const latest = {}; reports.forEach((r) => { latest[r.beneficiary_id] = r; });
  const latestActive = active.map((b) => latest[b.id]).filter(Boolean);
  const avg = (arr) => arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null;
  const thisM = reports.filter((r) => r.month === thisMonth()).length;
  const ratings = latestActive.map((r) => num(r.answers?.training_rating)).filter((x) => x > 0);
  const jobs = latestActive.reduce((s, r) => s + num(r.answers?.workers_count), 0);
  const deps = active.reduce((s, b) => s + num(b.dependents), 0) + latestActive.reduce((s, r) => s + num(r.answers?.workers_dependents), 0);

  const months = []; for (let i = 11; i >= 0; i--) months.push(addMonths(thisMonth(), -i));
  const byM = months.map((m) => { const rs = reports.filter((r) => r.month === m); const sum = rs.reduce((s, r) => s + num(r.profit), 0); return { m, n: rs.length, sum, avg: rs.length ? sum / rs.length : 0 }; });
  const maxSum = Math.max(1, ...byM.map((x) => Math.abs(x.sum)));
  const fin = (list) => { const ls = list.map(loanInfo); const loan = ls.reduce((a, x) => a + x.loan, 0), repaid = ls.reduce((a, x) => a + x.repaid, 0);
    return { n: list.length, received: ls.reduce((a, x) => a + x.received, 0), loan, repaid, remaining: ls.reduce((a, x) => a + x.remaining, 0), pct: loan ? repaid / loan : null }; };
  const all = fin(benefs);
  const eds = [...new Set(benefs.map((b) => b.edition || "–"))].sort();

  view().innerHTML = `
    <div class="bar"><h2>${t("summary")}</h2><button id="xl">⤓ ${t("export_excel")}</button></div>
    <div class="tiles">
      <div class="tile"><span>${t("active_benef")}</span><b>${active.length}</b></div>
      <div class="tile"><span>${t("total_visits")}</span><b>${benefs.reduce((s, b) => s + Number(b.visit_count), 0)}</b></div>
      <div class="tile"><span>${t("reports_this_month")}</span><b>${thisM} / ${active.length}</b></div>
      <div class="tile"><span>${t("avg_profit")}</span><b>${money(avg(latestActive.map((r) => num(r.profit))))}</b></div>
      <div class="tile"><span>${t("total_jobs")}</span><b>${fmt(jobs)}</b></div>
      <div class="tile"><span>${t("total_dependents")}</span><b>${fmt(deps)}</b></div>
      <div class="tile"><span>${t("avg_rating")}</span><b>${ratings.length ? avg(ratings).toFixed(1) + " / 10" : "–"}</b></div>
      <div class="tile"><span>${t("total_received")}</span><b>${fmt(all.received)}</b></div>
      <div class="tile"><span>${t("total_repaid")}</span><b>${fmt(all.repaid)}</b></div>
      <div class="tile"><span>${t("total_remaining")}</span><b>${fmt(all.remaining)}</b></div>
      <div class="tile"><span>${t("repayment_pct")}</span><b>${pctText(all.pct)}</b></div>
    </div>
    <div class="card"><h3>${t("by_edition")}</h3><div class="scroll"><table>
      <thead><tr><th>${t("edition")}</th><th>${t("beneficiaries_n")}</th><th>${t("amount_received")}</th><th>${t("amount_repaid")}</th><th>${t("amount_remaining")}</th><th>${t("repayment_pct")}</th></tr></thead>
      <tbody>${eds.map((e) => { const x = fin(benefs.filter((b) => (b.edition || "–") === e));
        return `<tr><td><b>${esc(e)}</b></td><td>${x.n}</td><td>${fmt(x.received)}</td><td>${fmt(x.repaid)}</td><td>${fmt(x.remaining)}</td><td>${pctText(x.pct)}</td></tr>`; }).join("")}</tbody>
    </table></div></div>
    <div class="card"><h3>${t("by_month")}</h3><div class="scroll"><table>
      <thead><tr><th>${t("month")}</th><th>${t("n_reports")}</th><th>${t("sum_profit")}</th><th>${t("avg_profit")}</th><th></th></tr></thead>
      <tbody>${byM.map((x) => `<tr><td>${monthLabel(x.m)}</td><td>${x.n}</td><td>${fmt(x.sum)}</td><td>${fmt(x.avg)}</td>
        <td class="barcell"><span class="hbar ${x.sum < 0 ? "neg" : ""}" style="width:${Math.round(Math.abs(x.sum) / maxSum * 100)}%"></span></td></tr>`).join("")}</tbody>
    </table></div></div>`;
  document.getElementById("xl").onclick = exportExcel;
}

async function exportExcel() {
  toast(t("loading"));
  const XLSX = await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm");
  const [{ data: benefs }, { data: reports }, { data: visits }, { data: pays }] = await Promise.all([
    sb.from("beneficiary_overview").select("*").order("owner_name"),
    sb.from("monthly_reports").select("*").order("month"),
    sb.from("visits").select("*").order("visit_date"),
    sb.from("repayments").select("*").order("paid_on"),
  ]);
  const name = {}; benefs.forEach((b) => { name[b.id] = b.owner_name; });
  const L = (k) => t(k);
  const s1 = benefs.map((b) => { const p = programInfo(b); const ln = loanInfo(b); return {
    [L("edition")]: b.edition || "", [L("owner_name")]: b.owner_name, [L("username")]: b.username || "", [L("phone")]: b.phone || "", [L("governorate")]: b.governorate || "",
    [L("area")]: b.area || "", [L("district")]: b.district || "", [L("business_name")]: bName(b), [L("business_description")]: bDesc(b),
    [L("sector")]: trSector(b.sector), [L("geographic_area")]: trArea(b.geographic_area), [L("marital_status")]: b.marital_status ? L(b.marital_status) : "",
    [L("dependents")]: b.dependents ?? "", [L("employees")]: b.employees ?? "", [L("program_start_date")]: b.program_start_date, [L("month")]: p.state === "running" ? `${p.idx}/${p.total}` : programText(p),
    [L("visits")]: Number(b.visit_count), [L("last_visit")]: b.last_visit || "", [L("reports")]: Number(b.reports_submitted), [L("last_profit")]: b.last_profit ?? "",
    [L("amount_received")]: ln.received, [L("grant_amount")]: b.grant_amount ?? "", [L("loan_amount")]: b.loan_amount ?? "",
    [L("amount_repaid")]: ln.repaid, [L("amount_remaining")]: ln.remaining, [L("repayment_pct")]: ln.pct === null ? "" : Math.round(ln.pct * 1000) / 10,
    [L("income_12m")]: b.income_12m ?? "", [L("profit_12m")]: b.profit_12m ?? "", [L("active")]: b.active ? L("yes") : L("no") }; });
  const s2 = reports.map((r) => { const c = calcReport(r); const row = {
    [L("owner_name")]: name[r.beneficiary_id], [L("month")]: r.month.slice(0, 7), status: r.status,
    [L("total_sales")]: c.sales, [L("material_cost")]: c.material, [L("labour_cost")]: c.labour, [L("depreciation")]: Math.round(c.dep),
    [L("fixed_costs")]: c.fixed, [L("total_costs")]: Math.round(c.totalCosts), [L("profit")]: Math.round(c.profit) };
    QUESTIONS.forEach((q) => { row[q[S.lang]] = r.answers?.[q.key] ?? ""; }); return row; });
  const s3 = reports.flatMap((r) => (r.sales || []).map((x) => ({ [L("owner_name")]: name[r.beneficiary_id], [L("month")]: r.month.slice(0, 7),
    [L("day")]: x.day ?? "", [L("item")]: x.item ?? "", [L("qty")]: num(x.qty), [L("unit_price")]: num(x.price), [L("unit_cost")]: num(x.unit_cost),
    [L("line_total")]: num(x.qty) * num(x.price) })));
  const s4 = visits.map((v) => ({ [L("owner_name")]: name[v.beneficiary_id], [L("visit_date")]: v.visit_date, [L("coach")]: v.coach_name || "",
    [L("coach_notes")]: v.notes || "", [L("challenges_v")]: v.challenges || "", [L("suggestions_v")]: v.suggestions || "" }));
  const s5 = pays.map((x) => ({ [L("owner_name")]: name[x.beneficiary_id], [L("paid_on")]: x.paid_on, [L("amount")]: num(x.amount), [L("note")]: x.note || "" }));
  const wb = XLSX.utils.book_new();
  [[s1, L("beneficiaries")], [s2, L("reports")], [s3, L("sales")], [s4, L("visits")], [s5, L("repayments")]].forEach(([rows, n]) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{}]); if (S.lang === "ar") ws["!views"] = [{ RTL: true }];
    XLSX.utils.book_append_sheet(wb, ws, n.slice(0, 31));
  });
  XLSX.writeFile(wb, `WIP-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// ============================================================ MONTHLY REPORT
async function viewReport(bid, month) {
  if (!/^\d{4}-\d{2}-01$/.test(month)) return go(isCoord() ? `#/b/${bid}` : "#/");
  const [{ data: b, error }, { data: existing }, { data: prev }] = await Promise.all([
    sb.from("beneficiaries").select("*").eq("id", bid).single(),
    sb.from("monthly_reports").select("*").eq("beneficiary_id", bid).eq("month", month).maybeSingle(),
    sb.from("monthly_reports").select("assets,workers,costs").eq("beneficiary_id", bid).lt("month", month).order("month", { ascending: false }).limit(6),
  ]);
  if (error) throw error;
  // New report: copy machines, workers and fixed costs from the most recent earlier report that has them
  const pick = (k) => (prev || []).find((r) => k === "costs" ? Object.values(r.costs || {}).some((v) => String(v).trim() !== "") : (r[k] || []).length)?.[k];
  const R = existing ? structuredClone(existing) : {
    beneficiary_id: bid, month, status: "draft",
    sales: [{}, {}, {}], assets: pick("assets") ? structuredClone(pick("assets")) : [{}],
    workers: pick("workers") ? structuredClone(pick("workers")) : [{}],
    costs: pick("costs") ? structuredClone(pick("costs")) : {}, answers: {},
  };
  const media = R.id ? (await sb.from("media").select("*").eq("report_id", R.id)).data || [] : [];
  const p = programInfo(b);
  const back = isCoord() ? `#/b/${bid}/reports` : "#/";

  const monthOpts = []; for (let i = 0; i < p.total; i++) { const m = addMonths(p.start, i); if (monthsBetween(m, thisMonth()) >= 0) monthOpts.push(m); }
  if (!monthOpts.includes(month)) monthOpts.push(month);

  const tableSec = (sec, cols) => `
    <div class="scroll"><table class="edit" data-sec="${sec}">
      <thead><tr>${cols.map((c) => `<th>${t(c.label)}</th>`).join("")}<th></th></tr></thead>
      <tbody>${R[sec].map((row, i) => `<tr>${cols.map((c) => c.calc
        ? `<td class="calc" data-label="${t(c.label)}" data-calc="${c.key}" data-i="${i}">${fmt(c.calc(row))}</td>`
        : `<td data-label="${t(c.label)}"><input data-sec="${sec}" data-i="${i}" data-f="${c.key}" type="${c.type || "text"}" ${c.type === "number" ? 'inputmode="decimal" min="0" step="any"' : ""} value="${esc(row[c.key] ?? "")}"></td>`).join("")}
        <td><button type="button" class="ghost small delrow" data-sec="${sec}" data-i="${i}">×</button></td></tr>`).join("")}</tbody>
    </table></div><button type="button" class="ghost small addrow" data-sec="${sec}">${t("add_row")}</button>`;

  const SALES = [{ key: "day", label: "day", type: "number" }, { key: "item", label: "item" }, { key: "qty", label: "qty", type: "number" },
    { key: "price", label: "unit_price", type: "number" }, { key: "line_total", label: "line_total", calc: (r) => num(r.qty) * num(r.price) },
    { key: "unit_cost", label: "unit_cost", type: "number" }, { key: "line_cost", label: "line_cost", calc: (r) => num(r.qty) * num(r.unit_cost) }];
  const ASSETS = [{ key: "name", label: "asset_name" }, { key: "price", label: "purchase_price", type: "number" }, { key: "years", label: "years", type: "number" },
    { key: "dep", label: "monthly_dep", calc: (r) => num(r.years) > 0 ? num(r.price) / (num(r.years) * 12) : 0 }];
  const WORKERS = [{ key: "role", label: "worker_role" }, { key: "cost", label: "worker_cost", type: "number" }];

  const qHTML = (q) => {
    const v = R.answers[q.key] ?? ""; const label = `<span class="q">${esc(q[S.lang])}</span>`;
    if (q.type === "rating") return `<label>${label}<select data-q="${q.key}"><option value=""></option>${[...Array(10)].map((_, i) => `<option ${String(v) === String(i + 1) ? "selected" : ""}>${i + 1}</option>`).join("")}</select></label>`;
    if (q.type === "choice") return `<label>${label}<select data-q="${q.key}"><option value=""></option>${q.options.map((o) => `<option value="${o}" ${v === o ? "selected" : ""}>${t(o)}</option>`).join("")}</select></label>`;
    if (q.type === "number") return `<label>${label}<input data-q="${q.key}" type="number" inputmode="decimal" min="0" value="${esc(v)}"></label>`;
    return `<label>${label}<textarea data-q="${q.key}" rows="2">${esc(v)}</textarea></label>`;
  };

  function render() {
    view().innerHTML = `
      <a href="${back}" class="back">← ${t("back")}</a>
      <form class="card report" id="rf">
        <div class="bar">
          <div><h2>${t("report_for")} ${monthLabel(month)}</h2><div class="muted">${esc(b.owner_name)} · ${esc(bName(b))}</div></div>
          <div class="row">
            <select id="msel" title="${t("choose_month")}">${monthOpts.slice().reverse().map((m) => `<option value="${m}" ${m === month ? "selected" : ""}>${monthLabel(m)}</option>`).join("")}</select>
            <span class="badge st-${R.status}">${t("st_" + R.status)}</span>
            <button type="button" class="ghost noprint" onclick="window.print()">🖨</button>
          </div>
        </div>

        <h3>1. ${t("sales")}</h3>${tableSec("sales", SALES)}
        <h3>2. ${t("assets")}</h3>${tableSec("assets", ASSETS)}
        <h3>3. ${t("workers")}</h3>${tableSec("workers", WORKERS)}
        <h3>4. ${t("costs")}</h3>
        <div class="grid4">${COST_KEYS.map((k) => `<label>${t(k === "phone" ? "phone_cost" : k)}<input data-cost="${k}" type="number" inputmode="decimal" min="0" step="any" value="${esc(R.costs[k] ?? "")}"></label>`).join("")}</div>

        <h3>5. ${t("results")}</h3>
        <div class="results" id="res"></div>

        <h3>6. ${t("questions")}</h3>
        <div class="questions">${QUESTIONS.map(qHTML).join("")}</div>

        <h3 class="noprint">7. ${t("report_photos")}</h3>
        <div class="noprint">
          <label class="btn ghost file">📷 ${t("add_files")}<input type="file" id="rfiles" accept="image/*,video/*" multiple hidden></label>
          <span class="small muted" id="rsel"></span><div id="rgal"></div>
        </div>

        <div class="row sticky noprint">
          <button type="button" class="ghost" id="draft">${t("save_draft")}</button>
          <button type="submit" id="sub">${t("submit")}</button>
          <span class="muted small" id="rst"></span>
        </div>
      </form>`;
    drawResults(); bind();
    galleryHTML(media, { canDelete: true }).then((h) => { const g = document.getElementById("rgal"); if (g) { g.innerHTML = h; bindGallery(g, () => viewReport(bid, month)); } });
  }

  function drawResults() {
    const c = calcReport(R);
    document.getElementById("res").innerHTML = `
      <div><span>${t("total_sales")}</span><b>${fmt(c.sales)}</b></div>
      <div><span>${t("material_cost")}</span><b>${fmt(c.material)}</b></div>
      <div><span>${t("labour_cost")}</span><b>${fmt(c.labour)}</b></div>
      <div><span>${t("depreciation")}</span><b>${fmt(c.dep)}</b></div>
      <div><span>${t("fixed_costs")}</span><b>${fmt(c.fixed)}</b></div>
      <div><span>${t("total_costs")}</span><b>${fmt(c.totalCosts)}</b></div>
      <div class="profit ${c.profit < 0 ? "neg" : ""}"><span>${t("profit")}</span><b>${money(c.profit)}</b></div>`;
    document.querySelectorAll("td.calc").forEach((td) => {
      const sec = td.closest("table").dataset.sec; const row = R[sec][td.dataset.i] || {};
      const col = (sec === "sales" ? SALES : ASSETS).find((c) => c.key === td.dataset.calc);
      td.textContent = fmt(col.calc(row));
    });
  }

  function bind() {
    const f = document.getElementById("rf");
    f.addEventListener("input", (e) => {
      const el = e.target;
      if (el.dataset.sec) { R[el.dataset.sec][el.dataset.i][el.dataset.f] = el.value; drawResults(); }
      else if (el.dataset.cost) { R.costs[el.dataset.cost] = el.value; drawResults(); }
      else if (el.dataset.q) { R.answers[el.dataset.q] = el.value; }
    });
    f.addEventListener("change", (e) => { if (e.target.dataset.q) R.answers[e.target.dataset.q] = e.target.value; });
    f.querySelectorAll(".addrow").forEach((b) => b.onclick = () => { R[b.dataset.sec].push({}); render(); });
    f.querySelectorAll(".delrow").forEach((b) => b.onclick = () => { R[b.dataset.sec].splice(+b.dataset.i, 1); if (!R[b.dataset.sec].length) R[b.dataset.sec].push({}); render(); });
    document.getElementById("msel").onchange = (e) => go(isCoord() ? `#/b/${bid}/r/${e.target.value}` : `#/r/${e.target.value}`);
    const fi = document.getElementById("rfiles");
    fi.onchange = () => { document.getElementById("rsel").textContent = fi.files.length ? `${fi.files.length} ✓ → ${t("save")}` : ""; };
    document.getElementById("draft").onclick = () => save(R.status === "submitted" ? "submitted" : "draft");
    f.onsubmit = (e) => { e.preventDefault(); save("submitted"); };
  }

  async function save(status) {
    document.getElementById("draft").disabled = document.getElementById("sub").disabled = true;
    const clean = (arr) => arr.filter((r) => Object.values(r).some((v) => String(v ?? "").trim() !== ""));
    const c = calcReport(R);
    const rec = {
      beneficiary_id: bid, month, sales: clean(R.sales), assets: clean(R.assets), workers: clean(R.workers),
      costs: R.costs, answers: R.answers, total_sales: c.sales, total_costs: Math.round(c.totalCosts * 100) / 100,
      profit: Math.round(c.profit * 100) / 100, status,
      submitted_at: status === "submitted" ? (R.submitted_at || new Date().toISOString()) : null,
    };
    if (!R.id) rec.created_by = S.profile.id;
    const { data, error } = await sb.from("monthly_reports").upsert(rec, { onConflict: "beneficiary_id,month" }).select().single();
    if (error) { toast(error.message, true); document.getElementById("draft").disabled = document.getElementById("sub").disabled = false; return; }
    const fi = document.getElementById("rfiles");
    if (fi.files.length) await uploadFiles([...fi.files], { beneficiary_id: bid, report_id: data.id }, document.getElementById("rst"));
    toast(status === "submitted" ? t("submitted_ok") : t("saved"));
    go(back);
    if (location.hash === back) route();
  }

  render();
}

// ============================================================ BENEFICIARY HOME
async function viewMyHome() {
  const b = S.myBenef; const id = b.id;
  const [{ data: reports }, { data: visits }, { data: media }] = await Promise.all([
    sb.from("monthly_reports").select("id,month,status,profit").eq("beneficiary_id", id).order("month", { ascending: false }),
    sb.from("visits").select("*").eq("beneficiary_id", id).order("visit_date", { ascending: false }),
    sb.from("media").select("*").eq("beneficiary_id", id).order("created_at", { ascending: false }),
  ]);
  const p = programInfo(b);
  const { data: ov } = await sb.from("beneficiary_overview").select("loan_amount,grant_amount,amount_repaid").eq("id", id).single();
  const { data: pays } = await sb.from("repayments").select("*").eq("beneficiary_id", id).order("paid_on", { ascending: false });
  const L = loanInfo(ov || b);
  const cur = reports.find((r) => r.month === thisMonth());
  const btn = cur?.status === "submitted"
    ? `<a class="btn big done" href="#/r/${thisMonth()}">${t("report_done")}</a>`
    : `<a class="btn big" href="#/r/${thisMonth()}">${cur ? t("edit_report") : t("fill_report")} – ${monthLabel(thisMonth())}</a>`;

  view().innerHTML = `
    <div class="card">
      <h2>${t("welcome", { name: esc(b.owner_name) })}</h2>
      <div class="muted">${esc(bName(b) || bDesc(b))}</div>
      <p><b>${programText(p)}</b></p>${progressBar(p)}
      ${p.state === "running" ? btn : ""}
    </div>
    <div class="card"><h3>${t("timeline", { n: p.total })}</h3>${timelineHTML(b, reports, "#/r/")}</div>
    ${L.loan > 0 ? `<div class="card"><h3>${t("loan")}</h3>
      <div class="results">
        <div><span>${t("loan_amount")}</span><b>${fmt(L.loan)}</b></div>
        <div><span>${t("amount_repaid")}</span><b>${fmt(L.repaid)}</b></div>
        <div><span>${t("amount_remaining")}</span><b>${fmt(L.remaining)}</b></div>
        <div><span>${t("repayment_pct")}</span><b>${pctText(L.pct)}</b></div></div>
      ${(pays || []).length ? `<ul class="plain">${pays.map((x) => `<li>${dateLabel(x.paid_on)} · <b>${money(x.amount)}</b> ${esc(x.note || "")}</li>`).join("")}</ul>` : ""}
    </div>` : ""}
    <div class="card"><h3>${t("my_reports")}</h3>
      ${reports.length ? `<ul class="plain">${reports.map((r) => `<li><a href="#/r/${esc(r.month)}">${monthLabel(r.month)}</a>
        <span class="badge st-${r.status}">${t("st_" + r.status)}</span> ${t("profit")}: <b>${money(r.profit)}</b></li>`).join("")}</ul>` : `<p class="muted">${t("no_reports")}</p>`}
    </div>
    <div class="card"><h3>${t("my_visits")}</h3><div id="mv"></div></div>
    <div class="card"><h3>${t("media")}</h3>
      <label class="btn ghost file">📷 ${t("add_files")}<input type="file" id="mf" accept="image/*,video/*" multiple hidden></label>
      <span class="muted small" id="ms"></span><div id="mg"></div></div>`;

  document.getElementById("mv").innerHTML = visits.length ? (await Promise.all(visits.map(async (v) => `
    <div class="visit"><strong>📅 ${dateLabel(v.visit_date)}</strong> <span class="muted small">${esc(v.coach_name || "")}</span>
      ${visitText(v)}${await galleryHTML(media.filter((m) => m.visit_id === v.id), { quiet: true })}</div>`))).join("")
    : `<p class="muted">${t("no_visits")}</p>`;
  bindGallery(document.getElementById("mv"));
  const own = media.filter((m) => !m.visit_id);
  document.getElementById("mg").innerHTML = await galleryHTML(own, { canDelete: true });
  bindGallery(document.getElementById("mg"), viewMyHome);
  document.getElementById("mf").onchange = async (e) => { await uploadFiles([...e.target.files], { beneficiary_id: id }, document.getElementById("ms")); viewMyHome(); };
}

// ============================================================ start
(async function start() {
  renderShell(); loading();
  if (SUPABASE_URL.includes("YOUR-PROJECT")) {
    view().innerHTML = `<div class="card"><h2>Setup needed</h2><p>Open <code>docs/config.js</code> and paste your Supabase URL and anon key.</p></div>`; return;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (session) await loadProfile();
  renderShell(); route();
  window.addEventListener("hashchange", route);
  sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") { S.profile = null; renderShell(); route(); } });
})();
