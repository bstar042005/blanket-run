// Shared API client, session state, matching logic, and DOM helpers

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
  }
  return node;
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function icon(name, size = 18) {
  return el("i", { "data-lucide": name, width: String(size), height: String(size), "aria-hidden": "true" });
}

let inflight = 0;

function getSession() {
  try {
    const raw = localStorage.getItem("br-session");
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function setSession(session) {
  try {
    localStorage.setItem("br-session", JSON.stringify(session));
    if (session?.user?.name) localStorage.setItem("br-name", session.user.name);
  } catch (e) {}
}

function clearSession() {
  try {
    localStorage.removeItem("br-session");
  } catch (e) {}
}

const getName = () => {
  const s = getSession();
  if (s?.user?.name) return s.user.name;
  try { return localStorage.getItem("br-name") || ""; } catch (e) { return ""; }
};

const setName = (n) => {
  try { localStorage.setItem("br-name", n); } catch (e) {}
};

async function api(path, method = "GET", body) {
  inflight++;
  try {
    const headers = {};
    if (body) headers["content-type"] = "application/json";
    const session = getSession();
    if (session?.token) headers["authorization"] = `Bearer ${session.token}`;

    const res = await fetch(API + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const err = new Error((data && data.error) || `Request failed (${res.status}).`);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    inflight--;
  }
}

function banner(text, kind = "ok", targetId = "banner") {
  const box = document.getElementById(targetId);
  if (!box) return;
  box.replaceChildren(text ? el("div", { class: "msg " + kind, role: "status" }, text) : "");
}

function pointLink(point) {
  return el("a", {
    href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(point),
    target: "_blank",
    rel: "noopener",
  }, point);
}

function directionsLink(from, to) {
  return "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(from) + "&destination=" + encodeURIComponent(to);
}

function computeImpact(items) {
  const totals = { delivered: 0, available: 0, claimed: 0 };
  for (const b of items) {
    const qty = Number(b.qty) || 0;
    if (b.status === "delivered") totals.delivered += qty;
    else if (b.status === "available") totals.available += qty;
    else if (b.status === "claimed" || b.status === "picked_up") totals.claimed += qty;
  }
  return totals;
}

function impactCards(t) {
  const card = (value, label) =>
    el("div", { class: "impact-card" },
      el("div", { class: "big" }, String(value)),
      el("div", { class: "meta" }, label));
  return [
    card(t.delivered, "Items delivered"),
    card(t.available, "Items waiting"),
    card(t.claimed, "Items on the way"),
  ];
}

function normalizeItem(item) {
  const s = String(item || "").trim().toLowerCase().replace(/\s+/g, "");
  return s.endsWith("s") && s.length > 3 ? s.slice(0, -1) : s;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 10) / 10;
}

function matchBundlesAndRequests(bundles, requests, filters = {}) {
  const URGENCY_SCORE = { high: 30, medium: 20, low: 10 };
  const cityFilter = (filters.city || "").trim().toLowerCase();
  const itemFilter = normalizeItem(filters.item || "");
  const urgencyFilter = (filters.urgency || "").trim().toLowerCase();
  const maxDist = Number(filters.maxDistance) || 0;

  const fulfilledByReq = {};
  for (const b of bundles) {
    if (b.requestId && ["claimed", "picked_up", "delivered"].includes(b.status)) {
      fulfilledByReq[b.requestId] = (fulfilledByReq[b.requestId] || 0) + Number(b.qty || 0);
    }
  }

  const available = bundles.filter(b => b.status === "available" && Number(b.qty || 0) > 0);
  const matches = [];

  for (const r of requests) {
    const remaining = Math.max(0, Number(r.qty || 0) - (fulfilledByReq[r.id] || 0));
    if (remaining <= 0) continue;

    const reqItem = normalizeItem(r.item);
    if (itemFilter && reqItem !== itemFilter) continue;

    const reqUrgency = String(r.urgency || "Medium").toLowerCase();
    if (urgencyFilter && reqUrgency !== urgencyFilter) continue;

    const reqCity = String(r.city || "").trim().toLowerCase();
    if (cityFilter && reqCity && reqCity !== cityFilter) continue;

    for (const b of available) {
      if (normalizeItem(b.item) !== reqItem) continue;
      const bCity = String(b.city || "").trim().toLowerCase();
      if (cityFilter && bCity && bCity !== cityFilter) continue;

      const availQty = Number(b.qty || 0);
      const recommendedQty = Math.min(availQty, remaining);
      let distanceKm = null;
      if (b.lat && b.lng && r.lat && r.lng) {
        distanceKm = haversineKm(Number(b.lat), Number(b.lng), Number(r.lat), Number(r.lng));
      }
      if (maxDist > 0 && distanceKm !== null && distanceKm > maxDist) continue;

      let score = (URGENCY_SCORE[reqUrgency] || 15) + Math.min(25, recommendedQty);
      if (reqCity && bCity && reqCity === bCity) score += 20;
      if (distanceKm !== null) score += Math.max(0, 20 - distanceKm);

      const reasons = ["Item matches shelter need"];
      if (reqUrgency === "high") reasons.push("High urgency");
      if (reqCity && bCity && reqCity === bCity) reasons.push("Same city");
      if (recommendedQty === remaining) reasons.push("Covers remaining need");

      matches.push({
        bundleId: b.id,
        requestId: r.id,
        bundle: b,
        request: r,
        item: b.item,
        availableQty: availQty,
        remainingNeed: remaining,
        recommendedQty,
        point: b.point,
        pointAddress: b.address || b.point,
        pointCity: b.city || "",
        shelter: r.shelter,
        shelterAddress: r.location || r.shelter,
        shelterCity: r.city || "",
        urgency: r.urgency || "Medium",
        distanceKm,
        score: Math.round(score * 10) / 10,
        explanation: reasons.join(" · "),
      });
    }
  }

  if (filters.sort === "distance") {
    matches.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999) || b.score - a.score);
  } else {
    matches.sort((a, b) => b.score - a.score || (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  }
  return matches;
}

// Local notification log for user actions & refresh updates
function getNotifications() {
  try {
    return JSON.parse(localStorage.getItem("br-notifs") || "[]");
  } catch (e) {
    return [];
  }
}

function addNotification(title, detail = "") {
  const list = getNotifications();
  list.unshift({
    id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    title,
    detail,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    read: false,
  });
  try {
    localStorage.setItem("br-notifs", JSON.stringify(list.slice(0, 20)));
  } catch (e) {}
}

function markAllNotificationsRead() {
  const list = getNotifications().map(n => ({ ...n, read: true }));
  try {
    localStorage.setItem("br-notifs", JSON.stringify(list));
  } catch (e) {}
}

function formatDate(ts) {
  if (!ts) return "Just now";
  const d = new Date(Number(ts) > 1e12 ? Number(ts) : Number(ts) * 1000);
  return isNaN(d.getTime()) ? String(ts) : d.toLocaleDateString();
}
