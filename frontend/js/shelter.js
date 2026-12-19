// Shelter Dashboard: Add/Edit Request, Current Requirements, Request History

let shelterTab = "requests";
let shelterEditing = null;
let shelterHistoryFilter = "all";

async function renderShelterDashboard() {
  const session = getSession();
  const user = session?.user || { name: "Shelter Coordinator", shelterName: "", address: "", city: "", state: "", role: "shelter" };

  let requests = [];
  let bundles = [];
  try {
    const [rRes, bRes] = await Promise.all([api("/requests"), api("/bundles")]);
    requests = Array.isArray(rRes) ? rRes : (rRes?.value || []);
    bundles = Array.isArray(bRes) ? bRes : (bRes?.value || []);
  } catch (e) {}

  const myShelterName = (user.shelterName || "").trim().toLowerCase();
  const myRequests = requests.filter(r =>
    (user.id && r.shelterId === user.id) ||
    (myShelterName && String(r.shelter || "").trim().toLowerCase() === myShelterName) ||
    !user.id
  );

  const navItems = [
    ["overview", "layout-dashboard", "Dashboard"],
    ["requests", "clipboard-list", "My Requests"],
    ["add", "plus-circle", shelterEditing ? "Edit Request" : "Add Request"],
    ["history", "history", "Request History"],
    ["profile", "user", "Profile"],
  ];

  let content;
  if (shelterTab === "add") content = buildShelterRequestForm(user, shelterEditing);
  else if (shelterTab === "history") content = buildShelterRequestsList(myRequests, bundles, true);
  else if (shelterTab === "profile") content = session?.user ? renderProfilePanel(user) : el("div", { class: "card" }, "Log in to edit your profile.");
  else if (shelterTab === "overview") content = buildShelterOverview(myRequests, bundles);
  else content = buildShelterRequestsList(myRequests, bundles, false);

  renderDashboardShell({
    role: "shelter",
    user,
    activeTab: shelterTab,
    navItems,
    onTabChange: (t) => {
      if (t !== "add") shelterEditing = null;
      shelterTab = t;
      renderShelterDashboard();
    },
    extraTopbar: el("button", {
      type: "button",
      class: "btn btn-terracotta btn-sm",
      onclick: () => { shelterEditing = null; shelterTab = "add"; renderShelterDashboard(); }
    }, icon("plus", 16), "New Request"),
    content,
  });
}

function summarizeRequest(r, bundles) {
  const norm = normalizeItem(r.item);
  const matching = bundles.filter(b => normalizeItem(b.item) === norm);
  const sumStatus = (statuses) => matching
    .filter(b => statuses.includes(b.status))
    .reduce((s, b) => s + Number(b.qty || 0), 0);

  const available = sumStatus(["available"]);
  const inTransit = sumStatus(["claimed", "picked_up"]);
  const delivered = sumStatus(["delivered"]);
  const required = Number(r.qty || 0);
  const fulfilled = inTransit + delivered;
  const remaining = Math.max(0, required - fulfilled);

  let statusLabel = "Pending";
  let statusClass = "pending";
  if (remaining === 0 && required > 0) {
    statusLabel = "Completed";
    statusClass = "completed";
  } else if (fulfilled > 0) {
    statusLabel = "Partially Fulfilled";
    statusClass = "partial";
  }
  return { available, inTransit, delivered, required, fulfilled, remaining, statusLabel, statusClass };
}

function buildShelterOverview(requests, bundles) {
  let totalReq = 0, totalFulfilled = 0, totalRemaining = 0;
  for (const r of requests) {
    const s = summarizeRequest(r, bundles);
    totalReq += s.required;
    totalFulfilled += s.fulfilled;
    totalRemaining += s.remaining;
  }
  return el("div", {},
    el("div", { class: "impact" },
      el("div", { class: "impact-card" }, el("div", { class: "big" }, String(totalReq)), el("div", { class: "meta" }, "Total items needed")),
      el("div", { class: "impact-card" }, el("div", { class: "big" }, String(totalFulfilled)), el("div", { class: "meta" }, "Claimed or delivered")),
      el("div", { class: "impact-card" }, el("div", { class: "big" }, String(totalRemaining)), el("div", { class: "meta" }, "Still needed"))
    ),
    buildShelterRequestsList(requests, bundles, false)
  );
}

function buildShelterRequestsList(requests, bundles, isHistory) {
  const enriched = requests.map(r => ({ r, stats: summarizeRequest(r, bundles) }));
  const filtered = enriched.filter(({ stats }) => {
    if (!isHistory) return stats.remaining > 0 || stats.statusLabel !== "Completed";
    if (shelterHistoryFilter === "all") return true;
    if (shelterHistoryFilter === "pending") return stats.statusLabel === "Pending";
    if (shelterHistoryFilter === "partial") return stats.statusLabel === "Partially Fulfilled";
    if (shelterHistoryFilter === "completed") return stats.statusLabel === "Completed";
    return true;
  });

  const filterBar = isHistory
    ? el("div", { class: "filter-bar" },
        ...["all", "pending", "partial", "completed"].map(f =>
          el("button", {
            type: "button",
            class: "btn btn-sm " + (shelterHistoryFilter === f ? "btn-primary" : "btn-secondary"),
            onclick: () => { shelterHistoryFilter = f; renderShelterDashboard(); }
          }, f === "all" ? "All" : f === "partial" ? "Partially Fulfilled" : f.charAt(0).toUpperCase() + f.slice(1))
        ))
    : null;

  return el("div", {},
    filterBar,
    filtered.length
      ? el("div", { class: "list-stack" },
          ...filtered.map(({ r, stats }) => {
            const urg = (r.urgency || "Medium").toLowerCase();
            return el("div", { class: `row urgency-${urg}` },
              el("div", {},
                el("div", { class: "big" }, `${r.qty} × ${r.item}`),
                el("div", { class: "meta" }, `${r.shelter}${r.location ? " · " + r.location : ""}`),
                el("div", { class: "meta" },
                  `Fulfilled: ${stats.fulfilled} (Delivered: ${stats.delivered}, On way: ${stats.inTransit}) · Remaining: ${stats.remaining} · Available nearby: ${stats.available}`),
                r.requiredBy ? el("div", { class: "meta" }, `Needed by: ${r.requiredBy}`) : null
              ),
              el("div", { class: "who" },
                el("span", { class: "pill " + urg }, `${r.urgency || "Medium"} urgency`),
                el("span", { class: "pill " + stats.statusClass }, stats.statusLabel),
                el("button", {
                  type: "button",
                  class: "btn btn-secondary btn-sm",
                  onclick: () => { shelterEditing = r; shelterTab = "add"; renderShelterDashboard(); }
                }, "Edit"),
                el("button", {
                  type: "button",
                  class: "btn btn-secondary btn-sm",
                  onclick: async () => {
                    if (!confirm("Cancel this shelter request?")) return;
                    try {
                      await api(`/requests/${encodeURIComponent(r.id)}`, "DELETE");
                      addNotification("Request cancelled", `${r.qty} × ${r.item} at ${r.shelter}`);
                      banner("Request cancelled.", "ok");
                      renderShelterDashboard();
                    } catch (e) {
                      banner(e.message, "err");
                    }
                  }
                }, "Cancel")
              )
            );
          })
        )
      : el("div", { class: "empty" }, "No shelter requests found in this view.")
  );
}

function buildShelterRequestForm(user, editing) {
  const defaultShelter = editing?.shelter || user.shelterName || user.name || "";
  const defaultLocation = editing?.location || user.address || (user.city ? `${user.city}${user.state ? ", " + user.state : ""}` : "");

  const form = el("form", { class: "card form-grid" },
    el("h3", {}, editing ? "Update Shelter Request" : "Add New Request"),
    el("div", { class: "form-row" },
      el("label", {}, "Shelter Name *", el("input", { name: "shelter", value: defaultShelter, required: "" })),
      el("label", {}, "Item Needed *", el("input", { name: "item", value: editing?.item || "", placeholder: "Blanket, Jacket, Sweater", required: "" }))
    ),
    el("div", { class: "form-row" },
      el("label", {}, "Quantity Needed *", el("input", { name: "qty", type: "number", min: "1", max: "10000", value: editing?.qty || "", required: "" })),
      el("label", {}, "Urgency *",
        el("select", { name: "urgency" },
          ...["Low", "Medium", "High"].map(u => el("option", { value: u, selected: (editing?.urgency || "Medium") === u ? "selected" : null }, u))))
    ),
    el("div", { class: "form-row" },
      el("label", {}, "Required By Date", el("input", { name: "requiredBy", type: "date", value: editing?.requiredBy || "" })),
      el("label", {}, "Shelter Location *", el("input", { name: "location", value: defaultLocation, required: "" }))
    ),
    el("div", { class: "who" },
      el("button", { type: "submit", class: "btn btn-terracotta" }, editing ? "Save Changes" : "Submit Request"),
      editing ? el("button", {
        type: "button",
        class: "btn btn-secondary",
        onclick: () => { shelterEditing = null; shelterTab = "requests"; renderShelterDashboard(); }
      }, "Cancel Edit") : null
    )
  );

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const qty = Number(fd.get("qty"));
    if (!Number.isInteger(qty) || qty <= 0) {
      banner("Quantity must be a positive whole number.", "err");
      return;
    }
    const payload = {
      shelter: String(fd.get("shelter")).trim(),
      item: String(fd.get("item")).trim(),
      qty,
      urgency: String(fd.get("urgency")),
      requiredBy: String(fd.get("requiredBy") || "").trim(),
      location: String(fd.get("location")).trim(),
      city: user.city || "",
      state: user.state || "",
      shelterId: user.id || "",
    };
    if (editing?.id) payload.id = editing.id;

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await api("/requests", "POST", payload);
      addNotification(editing ? "Request updated" : "Request posted", `${qty} × ${payload.item}`);
      shelterEditing = null;
      shelterTab = "requests";
      banner("Shelter request saved.", "ok");
      renderShelterDashboard();
    } catch (e) {
      banner(e.message, "err");
    } finally {
      btn.disabled = false;
    }
  });

  return form;
}
