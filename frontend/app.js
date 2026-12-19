// Blanket Run main router, auto-refresh, and legacy-compatible Bundles / Requests views

const app = document.getElementById("app");
let refreshTimer = null;
let editingId = null;

function stopRefresh() {
  clearInterval(refreshTimer);
  refreshTimer = null;
}

function startRefresh(view) {
  stopRefresh();
  refreshTimer = setInterval(() => {
    if (document.hidden || inflight > 0) return;
    const a = document.activeElement;
    if (a && ["INPUT", "SELECT", "TEXTAREA"].includes(a.tagName)) return;
    if (view === "requests" && editingId) return;

    if (view === "bundles") loadBundles();
    else if (view === "requests") loadRequests();
    else if (view === "home") loadLandingImpact();
    else if (view === "volunteer" && volunteerTab === "matches") renderVolunteerDashboard();
    else if (view === "shelter" && shelterTab !== "add") renderShelterDashboard();
  }, 5000);
}

// ---------- Legacy-compatible #bundles & #requests views ----------
function nameBox() {
  const input = el("input", { id: "who", placeholder: "Your name", value: getName() });
  input.addEventListener("input", () => setName(input.value.trim()));
  return el("div", { class: "card who" }, el("label", { for: "who", style: "min-width:120px" }, "Your name"), input);
}

function needName() {
  const n = (document.getElementById("who")?.value || getName() || "").trim();
  if (!n) { banner("Please type your name first.", "err"); return null; }
  setName(n);
  return n;
}

async function bundlesView() {
  app.replaceChildren(
    el("div", { class: "legacy-page" },
      el("h2", {}, "Bundles"),
      el("p", { class: "meta", style: "margin-bottom:16px" }, "Stock at collection points. Claim a bundle to pick it up."),
      el("div", { id: "impact", class: "impact", "aria-live": "polite" },
        ...impactCards({ delivered: "–", available: "–", claimed: "–" })),
      nameBox(),
      el("div", { id: "banner" }),
      el("div", { id: "list", class: "list-stack", style: "margin-bottom:28px" }, el("p", { class: "empty" }, "Loading…")),
      el("h2", {}, "Add a bundle"),
      bundleForm()
    )
  );
  await loadBundles();
}

async function loadBundles() {
  const list = document.getElementById("list");
  if (!list) return;
  try {
    const [response, reqResponse] = await Promise.all([
      api("/bundles"),
      api("/requests").catch(() => []),
    ]);
    const items = Array.isArray(response) ? response : (response?.value || []);
    const reqs = Array.isArray(reqResponse) ? reqResponse : (reqResponse?.value || []);

    const impactBox = document.getElementById("impact");
    if (impactBox) impactBox.replaceChildren(...impactCards(computeImpact(items)));

    const order = { available: 0, claimed: 1, picked_up: 2, delivered: 3 };
    items.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || String(a.point || "").localeCompare(String(b.point || "")));
    list.replaceChildren(...(items.length
      ? items.map(b => bundleCard(b, reqs))
      : [el("p", { class: "empty" }, "No bundles yet. Add the first one below.")]));
  } catch (e) {
    list.replaceChildren(el("div", { class: "msg err" }, "Could not load bundles. Check your internet and refresh."));
  }
}

function bundleCard(b, reqs = []) {
  const me = getName();
  const actions = [];

  if (b.status === "available") {
    const matches = reqs.filter(r => normalizeItem(r.item) === normalizeItem(b.item));
    let pick = null;
    if (matches.length) {
      pick = el("select", { "aria-label": "Which shelter is this for?" },
        el("option", { value: "" }, "Which shelter is this for? (optional)"),
        ...matches.map(r => el("option", { value: r.id }, `${r.shelter} (needs ${r.qty})`)));
      actions.push(pick);
    }
    actions.push(actionBtn("Claim", "btn btn-primary btn-sm", b, "claim", "Claimed! It is yours to pick up.", () => {
      const chosen = pick && matches.find(r => r.id === pick.value);
      return chosen ? { requestId: chosen.id, shelter: chosen.shelter } : {};
    }));
  }

  if ((b.status === "claimed" || b.status === "picked_up") && b.claimedBy === me && me) {
    actions.push(actionBtn("Mark delivered", "btn btn-terracotta btn-sm", b, "deliver", "Marked delivered. Thank you!"));
  }

  return el("div", { class: "row status-" + b.status },
    el("div", {},
      el("div", { class: "big" }, `${b.qty} × ${b.item}`),
      el("div", { class: "meta" }, "At ", pointLink(b.point),
        (b.claimedBy ? ` · claimed by ${b.claimedBy}` : "") + (b.forShelter ? ` · for ${b.forShelter}` : "")),
      ...(b.requestWarning && b.claimedBy === me && b.status === "claimed"
        ? [el("div", { class: "meta", style: "color:var(--terracotta);font-weight:600" }, "WARNING: " + b.requestWarning)]
        : [])
    ),
    el("div", { class: "who" }, el("span", { class: "pill " + b.status }, b.status.replace("_", " ")), ...actions)
  );
}

function actionBtn(label, cls, b, action, okText, extra) {
  const btn = el("button", { class: cls, type: "button" }, label);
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
    await loadBundles();
  });
  return btn;
}

function bundleForm() {
  return simpleForm([
    ["point", "Collection point", "text"],
    ["item", "Item (blanket, jacket…)", "text"],
    ["qty", "How many", "number"]
  ], "Add bundle", async (v) => {
    await api("/bundles", "POST", v);
    banner("Bundle added.", "ok");
    await loadBundles();
  });
}

async function requestsView() {
  app.replaceChildren(
    el("div", { class: "legacy-page" },
      el("h2", {}, "Shelter requests"),
      el("p", { class: "meta", style: "margin-bottom:16px" }, "What nearby shelters need right now."),
      el("div", { id: "banner" }),
      el("div", { id: "list", class: "list-stack", style: "margin-bottom:28px" }, el("p", { class: "empty" }, "Loading…")),
      el("h2", { id: "formTitle" }, "Add a request"),
      requestForm()
    )
  );
  await loadRequests();
}

async function loadRequests() {
  const list = document.getElementById("list");
  if (!list) return;
  try {
    const [response, bundleResponse] = await Promise.all([api("/requests"), api("/bundles")]);
    const items = Array.isArray(response) ? response : (response?.value || []);
    const allBundles = Array.isArray(bundleResponse) ? bundleResponse : (bundleResponse?.value || []);
    items.sort((a, b) => String(a.shelter || "").localeCompare(String(b.shelter || "")));
    list.replaceChildren(...(items.length
      ? items.map(r => requestCard(r, allBundles))
      : [el("p", { class: "empty" }, "No requests yet.")]));
  } catch (e) {
    list.replaceChildren(el("div", { class: "msg err" }, "Could not load requests. Check your internet and refresh."));
  }
}

function requestCard(r, allBundles) {
  const norm = normalizeItem(r.item);
  const matching = allBundles.filter(b => normalizeItem(b.item) === norm);
  const sumFor = (status) => matching.filter(b => b.status === status).reduce((sum, b) => sum + Number(b.qty || 0), 0);

  const available = sumFor("available");
  const claimed = sumFor("claimed") + sumFor("picked_up");
  const delivered = sumFor("delivered");
  const stillNeeded = Math.max(0, Number(r.qty || 0) - claimed - delivered);

  const edit = el("button", { class: "alt btn-sm", type: "button" }, "Change");
  edit.addEventListener("click", () => {
    editingId = r.id;
    const f = document.getElementById("reqform");
    for (const k of ["shelter", "item", "qty"]) {
      f.querySelector(`[name="${k}"]`).value = r[k];
    }
    document.getElementById("formTitle").textContent = "Change this request";
    f.scrollIntoView({ behavior: "smooth" });
  });

  const cancel = el("button", { class: "alt btn-sm", type: "button" }, "Cancel");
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

  return el("div", { class: "row" },
    el("div", {},
      el("div", { class: "big" }, `${r.qty} × ${r.item}`),
      el("div", { class: "meta" }, `Needed at ${r.shelter}`),
      el("div", { class: "meta" }, `Available now: ${available} · Claimed: ${claimed} · Still needed: ${stillNeeded}`)
    ),
    el("div", { class: "who" }, edit, cancel)
  );
}

function requestForm() {
  const f = simpleForm([
    ["shelter", "Shelter name", "text"],
    ["item", "Item needed", "text"],
    ["qty", "How many", "number"]
  ], "Save request", async (v) => {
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

function simpleForm(fields, submitText, onSubmit) {
  const form = el("form", { class: "card form-grid" },
    ...fields.map(([name, label, type]) => {
      const props = { name, type, required: "" };
      if (type === "number") { props.min = "1"; props.step = "1"; }
      return el("label", {}, label, el("input", props));
    }),
    el("div", {}, el("button", { type: "submit", class: "btn btn-primary" }, submitText))
  );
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

// ---------- Router ----------
function route() {
  const rawHash = (location.hash || "#home").slice(1);
  const [viewPart, queryPart] = rawHash.split("?");
  const view = viewPart || "home";
  const params = new URLSearchParams(queryPart || "");

  stopRefresh();
  renderHeader(view);
  renderFooter();

  if (view === "how-it-works") {
    renderLanding("section-how-it-works");
    startRefresh("home");
  } else if (view === "about") {
    renderLanding("section-about");
    startRefresh("home");
  } else if (view === "login") {
    renderLogin();
  } else if (view === "signup") {
    renderSignup(params.get("role") || "donor");
  } else if (view === "donor") {
    renderDonorDashboard();
    startRefresh("donor");
  } else if (view === "shelter") {
    renderShelterDashboard();
    startRefresh("shelter");
  } else if (view === "volunteer") {
    renderVolunteerDashboard();
    startRefresh("volunteer");
  } else if (view === "bundles") {
    bundlesView();
    startRefresh("bundles");
  } else if (view === "requests") {
    requestsView();
    startRefresh("requests");
  } else {
    renderLanding();
    startRefresh("home");
  }
}

window.addEventListener("hashchange", route);
route();
