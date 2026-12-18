const app = document.getElementById("app");

// ---------- helpers ----------
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid !== null && kid !== undefined) node.append(kid);   // text is never treated as HTML
  }
  return node;
}

let inflight = 0;   // how many API calls are running right now

async function api(path, method = "GET", body) {
  inflight++;
  try {
    const res = await fetch(API + path, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data && data.error) || "Something went wrong. Please try again.");
    return data;
  } finally {
    inflight--;
  }
}

const getName = () => { try { return localStorage.getItem("br-name") || ""; } catch (e) { return ""; } };
const setName = (n) => { try { localStorage.setItem("br-name", n); } catch (e) {} };

function banner(text, kind) {
  const box = document.getElementById("banner");
  if (!box) return;
  box.replaceChildren(text ? el("div", { class: "msg " + kind, role: "status" }, text) : "");
}

function nameBox() {
  const input = el("input", { id: "who", placeholder: "Your name", value: getName() });
  input.addEventListener("input", () => setName(input.value.trim()));
  return el("div", { class: "card who" }, el("label", { for: "who" }, "Your name"), input);
}

function needName() {
  const n = (document.getElementById("who").value || "").trim();
  if (!n) { banner("Please type your name first.", "err"); return null; }
  setName(n);
  return n;
}

// ---------- impact counters ----------
// Adds up qty per status: delivered, available (waiting), claimed (on the way)
function computeImpact(items) {
  const totals = { delivered: 0, available: 0, claimed: 0 };
  for (const b of items) {
    if (b.status in totals) totals[b.status] += Number(b.qty) || 0;
  }
  return totals;
}

function impactCards(t) {
  const card = (value, label) =>
    el("div", { class: "card impact-card" },
      el("div", { class: "big" }, String(value)),
      el("div", { class: "meta" }, label));
  return [
    card(t.delivered, "Items delivered"),
    card(t.available, "Items waiting"),
    card(t.claimed, "Items on the way"),
  ];
}

// The box that sits at the top of the home and bundles screens
function impactBox() {
  return el("div", { id: "impact", class: "impact", "aria-live": "polite" },
    ...impactCards({ delivered: "–", available: "–", claimed: "–" }));
}

// Fills the box (if it is on screen) from a list of bundles
function renderImpact(items) {
  const box = document.getElementById("impact");
  if (!box) return;
  box.replaceChildren(...impactCards(computeImpact(items)));
}

// Used by the home screen, which has no bundle list of its own
async function loadImpact() {
  try {
    const response = await api("/bundles");
    const items = Array.isArray(response) ? response : (response?.value || []);
    renderImpact(items);
  } catch (e) {
    // keep whatever numbers are showing; the next refresh will try again
  }
}

// ---------- views ----------
function home() {
  app.replaceChildren(
    el("h2", {}, "Warm blankets, to the right place"),
    el("p", { class: "sub" }, "Collection points list what they have. Shelters say what they need. Volunteers claim a pickup and deliver it."),
    impactBox(),
    el("div", { class: "tiles" },
      el("a", { class: "card tile", href: "#bundles" }, el("div", { class: "big" }, "I'm a volunteer"), el("div", { class: "meta" }, "See bundles, claim one, mark it delivered")),
      el("a", { class: "card tile", href: "#requests" }, el("div", { class: "big" }, "I'm a shelter"), el("div", { class: "meta" }, "Tell volunteers what you need")),
    )
  );
  loadImpact();
}

async function bundles() {
  app.replaceChildren(
    el("h2", {}, "Bundles"),
    el("p", { class: "sub" }, "Stock at collection points. Claim a bundle to pick it up."),
    impactBox(),
    nameBox(),
    el("div", { id: "banner" }),
    el("div", { id: "list" }, el("p", { class: "empty" }, "Loading…")),
    el("h2", {}, "Add a bundle"),
    bundleForm()
  );
  await loadBundles();
}

async function loadBundles() {
  const list = document.getElementById("list");
  try {
    const [response, reqResponse] = await Promise.all([
      api("/bundles"),
      api("/requests").catch(() => []),
    ]);
    const items = Array.isArray(response) ? response : (response?.value || []);
    const reqs = Array.isArray(reqResponse) ? reqResponse : (reqResponse?.value || []);
    renderImpact(items);   // same data as the list below, so the numbers always match it
    const order = { available: 0, claimed: 1, delivered: 2 };
    items.sort((a, b) => order[a.status] - order[b.status] || a.point.localeCompare(b.point));
    list.replaceChildren(...(items.length ? items.map(b => bundleCard(b, reqs)) : [el("p", { class: "empty" }, "No bundles yet. Add the first one below.")]));
  } catch (e) {
    list.replaceChildren(el("div", { class: "msg err" }, "Could not load bundles. Check your internet and refresh."));
  }
}

// Turns a collection point name into a Google Maps link (no API key needed)
function pointLink(point) {
  return el("a", {
    href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(point),
    target: "_blank",
    rel: "noopener",
  }, point);
}

function bundleCard(b, reqs = []) {
  const me = getName();
  const actions = [];

  if (b.status === "available") {
    // Requests asking for the same item (ignoring upper/lower case)
    const matches = reqs.filter(r => r.item.toLowerCase() === b.item.toLowerCase());
    let pick = null;
    if (matches.length) {
      pick = el("select", { "aria-label": "Which shelter is this for?" },
        el("option", { value: "" }, "Which shelter is this for? (optional)"),
        ...matches.map(r => el("option", { value: r.id }, `${r.shelter} (needs ${r.qty})`)));
      actions.push(pick);
    }
    actions.push(actionBtn("Claim", "", b, "claim", "Claimed! It is yours to pick up.", () => {
      const chosen = pick && matches.find(r => r.id === pick.value);
      return chosen ? { requestId: chosen.id, shelter: chosen.shelter } : {};
    }));
  }

  if (b.status === "claimed" && b.claimedBy === me && me) actions.push(actionBtn("Mark delivered", "go", b, "deliver", "Marked delivered. Thank you!"));

  return el("div", { class: "card row" },
  el("div", {},
    el("div", { class: "big" }, `${b.qty} × ${b.item}`),
    el("div", { class: "meta" }, "At ", pointLink(b.point), (b.claimedBy ? ` · claimed by ${b.claimedBy}` : "") + (b.forShelter ? ` · for ${b.forShelter}` : "")),
    ...(b.requestWarning && b.claimedBy === me && b.status === "claimed"
      ? [el("div", { class: "meta" }, "WARNING: " + b.requestWarning)]
      : [])
  ),
  el("div", { class: "who" }, el("span", { class: "pill " + b.status }, b.status), ...actions)
  );
}

function actionBtn(label, cls, b, action, okText, extra) {
  const btn = el("button", { class: cls });
  btn.textContent = label;
  btn.addEventListener("click", async () => {
    const name = needName();
    if (!name) return;
    btn.disabled = true;
    try {
      await api(`/bundles/${encodeURIComponent(b.id)}/${action}`, "POST", { name, ...(extra ? extra() : {}) });
      banner(okText, "ok");
    } catch (e) {
      banner(e.message, "err");
    }
    await loadBundles();       // always refresh so you see the latest status
  });
  return btn;
}

function bundleForm() {
  return formFor([["point", "Collection point", "text"], ["item", "Item (blanket, jacket…)", "text"], ["qty", "How many", "number"]],
    "Add bundle", async (v) => { await api("/bundles", "POST", v); banner("Bundle added.", "ok"); await loadBundles(); });
}

async function requests() {
  app.replaceChildren(
    el("h2", {}, "Shelter requests"),
    el("p", { class: "sub" }, "What nearby shelters need right now."),
    el("div", { id: "banner" }),
    el("div", { id: "list" }, el("p", { class: "empty" }, "Loading…")),
    el("h2", { id: "formTitle" }, "Add a request"),
    requestForm()
  );
  await loadRequests();
}

let editingId = null;

async function loadRequests() {
  const list = document.getElementById("list");
  try {
    const response = await api("/requests");
    const items = Array.isArray(response) ? response : (response?.value || []);
    const bundleResponse = await api("/bundles");
    const allBundles = Array.isArray(bundleResponse) ? bundleResponse : (bundleResponse?.value || []);
    items.sort((a, b) => a.shelter.localeCompare(b.shelter));
    list.replaceChildren(...(items.length ? items.map(r => requestCard(r, allBundles)) : [el("p", { class: "empty" }, "No requests yet.")]));
  } catch (e) {
    list.replaceChildren(el("div", { class: "msg err" }, "Could not load requests. Check your internet and refresh."));
  }
}


function requestCard(r, allBundles) {
  const normalizeItem = (item) => String(item || "").toLowerCase().replace(/\s+/g, "");

  const matchingBundles = allBundles.filter(b => normalizeItem(b.item) === normalizeItem(r.item));
  const sumFor = (status) => matchingBundles
    .filter(b => b.status === status)
    .reduce((sum, b) => sum + Number(b.qty || 0), 0);

  const available = sumFor("available");
  const claimed = sumFor("claimed");
  const delivered = sumFor("delivered");
  const stillNeeded = Math.max(0, Number(r.qty || 0) - claimed - delivered);

  const edit = el("button", { class: "alt" });
  edit.textContent = "Change";
  edit.addEventListener("click", () => {
    editingId = r.id;
    const f = document.getElementById("reqform");
    for (const k of ["shelter", "item", "qty"]) {
      f.querySelector(`[name="${k}"]`).value = r[k];
    }
    document.getElementById("formTitle").textContent = "Change this request";
    f.scrollIntoView({ behavior: "smooth" });
  });

  const cancel = el("button", { class: "alt" });
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", async () => {
    if (!confirm("Cancel this request?")) return;

    cancel.disabled = true;
    try {
      await api(`/requests/${encodeURIComponent(r.id)}`, "DELETE");

      if (editingId === r.id) {
        editingId = null;
        document.getElementById("formTitle").textContent = "Add a request";
      }

      banner("Request cancelled.", "ok");
    } catch (e) {
      banner(e.message, "err");
    }

    await loadRequests();
  });

  return el("div", { class: "card row" },
    el("div", {},
      el("div", { class: "big" }, `${r.qty} × ${r.item}`),
      el("div", { class: "meta" }, `Needed at ${r.shelter}`),
      el("div", { class: "meta" },
        `Available now: ${available} · Claimed: ${claimed} · Still needed: ${stillNeeded}`)
    ),
    el("div", { class: "who" }, edit, cancel)
  );
}


function requestForm() {
  const f = formFor([["shelter", "Shelter name", "text"], ["item", "Item needed", "text"], ["qty", "How many", "number"]],
    "Save request", async (v) => {
      if (editingId) v.id = editingId;
      await api("/requests", "POST", v);
      editingId = null;
      document.getElementById("formTitle").textContent = "Add a request";
      banner("Request saved.", "ok");
      await loadRequests();
    });
  f.id = "reqform";
  return f;
}

function numField(name, type) {
  const props = { name, type, required: "" };
  if (type === "number") { props.min = "1"; props.step = "1"; }
  return el("input", props);
}

function formFor(fields, submitText, onSubmit) {
  const form = el("form", { class: "card" },
    ...fields.map(([name, label, type]) => el("label", {}, label, numField(name, type))),
    el("button", { type: "submit" }, submitText));
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector("button");
    const values = {};
    for (const [name, , type] of fields) {
      const raw = form.querySelector(`[name="${name}"]`).value.trim();
      values[name] = type === "number" ? Number(raw) : raw;
    }
    btn.disabled = true;
    try { await onSubmit(values); form.reset(); }
    catch (e) { banner(e.message, "err"); }
    btn.disabled = false;
  });
  return form;
}

// ---------- auto-refresh ----------
let refreshTimer = null;

function stopRefresh() {
  clearInterval(refreshTimer);
  refreshTimer = null;
}

function startRefresh(view) {
  stopRefresh();
  const load = view === "bundles" ? loadBundles : view === "requests" ? loadRequests : loadImpact;
  refreshTimer = setInterval(() => {
    if (document.hidden) return;            // tab is in the background
    if (inflight > 0) return;               // a request is still running
    const a = document.activeElement;
    if (a && ["INPUT", "SELECT", "TEXTAREA"].includes(a.tagName)) return;   // user is typing or choosing
    if (view === "requests" && editingId) return;   // user is changing a request
    load();                                 // only the list is replaced, so banners stay
  }, 5000);
}

// ---------- routing ----------
function route() {
  const view = (location.hash || "#home").slice(1);
  stopRefresh();                            // leaving a screen stops its timer
  document.querySelectorAll("nav a").forEach(a => a.classList.toggle("active", a.dataset.view === view));
  ({ bundles, requests }[view] || home)();
  // home refreshes its counters too, so every screen with counters stays current
  startRefresh(view === "bundles" || view === "requests" ? view : "home");
}

window.addEventListener("hashchange", route);
route();
