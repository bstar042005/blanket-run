// Volunteer Dashboard: Matched Pickups, My Pickups, Interactive Leaflet Map

let volunteerTab = "matches";
let volFilters = {
  exploreNearby: true,
  item: "",
  maxDistance: "",
  urgency: "",
  sort: "best",
};
let activeLeafletMap = null;

async function renderVolunteerDashboard() {
  const session = getSession();
  const user = session?.user || { name: getName() || "", city: "", state: "", role: "volunteer" };

  let bundles = [];
  let requests = [];
  try {
    const [bRes, rRes] = await Promise.all([api("/bundles"), api("/requests")]);
    bundles = Array.isArray(bRes) ? bRes : (bRes?.value || []);
    requests = Array.isArray(rRes) ? rRes : (rRes?.value || []);
  } catch (e) {}

  const effectiveCity = volFilters.exploreNearby ? "" : (user.city || "");
  const matches = matchBundlesAndRequests(bundles, requests, { ...volFilters, city: effectiveCity });

  const myName = (user.name || getName() || "").trim();
  const myPickups = bundles.filter(b => myName && b.claimedBy === myName && ["claimed", "picked_up", "delivered"].includes(b.status));
  const availableBundles = bundles.filter(b => b.status === "available");

  const navItems = [
    ["overview", "layout-dashboard", "Dashboard"],
    ["matches", "sparkles", "Matched Pickups"],
    ["requests", "clipboard-list", "Shelter Requests"],
    ["pickups", "truck", "My Pickups"],
    ["map", "map", "Map View"],
    ["profile", "user", "Profile"],
  ];

  let content;
  if (volunteerTab === "pickups") content = buildMyPickupsView(myPickups, myName);
  else if (volunteerTab === "requests") content = buildVolunteerRequestsView(requests, bundles);
  else if (volunteerTab === "map") content = buildMapView(matches, bundles, requests, user, true);
  else if (volunteerTab === "profile") content = session?.user ? renderProfilePanel(user) : el("div", { class: "card" }, "Log in to edit your profile.");
  else if (volunteerTab === "overview") content = buildVolunteerOverview(matches, myPickups, bundles);
  else content = buildMatchedPickupsView(matches, availableBundles, requests, user);

  renderDashboardShell({
    role: "volunteer",
    user: { ...user, name: myName || "Volunteer" },
    activeTab: volunteerTab,
    navItems,
    onTabChange: (t) => { volunteerTab = t; renderVolunteerDashboard(); },
    content,
  });

  if (volunteerTab === "matches" || volunteerTab === "map") {
    initVolunteerLeafletMap(matches, bundles, requests);
  }
}

function buildVolunteerOverview(matches, myPickups, bundles) {
  const inProgress = myPickups.filter(p => p.status === "claimed" || p.status === "picked_up").length;
  const completed = myPickups.filter(p => p.status === "delivered").length;
  const deliveredItems = bundles.filter(b => b.status === "delivered").reduce((s, b) => s + Number(b.qty || 0), 0);

  return el("div", {},
    el("div", { class: "grid-3", style: "margin-bottom:20px" },
      el("div", { class: "impact-card" }, el("div", { class: "big" }, String(matches.length)), el("div", { class: "meta" }, "Matched pickups available")),
      el("div", { class: "impact-card" }, el("div", { class: "big" }, String(inProgress)), el("div", { class: "meta" }, "Pickups in progress")),
      el("div", { class: "impact-card" }, el("div", { class: "big" }, String(completed)), el("div", { class: "meta" }, `Completed (${deliveredItems} total items delivered)`))
    ),
    el("div", { class: "card" },
      el("h3", {}, "Ready to deliver warmth?"),
      el("p", { class: "meta" }, "Review recommended donation-to-shelter matches and claim a pickup."),
      el("div", { class: "who", style: "margin-top:14px" },
        el("button", { type: "button", class: "btn btn-primary", onclick: () => { volunteerTab = "matches"; renderVolunteerDashboard(); } },
          icon("sparkles", 18), "View Matched Pickups"),
        el("button", { type: "button", class: "btn btn-secondary", onclick: () => { volunteerTab = "requests"; renderVolunteerDashboard(); } },
          icon("clipboard-list", 18), "View Shelter Requests"),
        el("button", { type: "button", class: "btn btn-secondary", onclick: () => { volunteerTab = "map"; renderVolunteerDashboard(); } },
          icon("map", 18), "Open Map View")
      )
    )
  );
}

function buildMatchedPickupsView(matches, availableBundles, requests, user) {
  const nameBar = !user.name
    ? el("div", { class: "card who" },
        el("label", { style: "flex:1" }, "Your Volunteer Name (required to claim)",
          el("input", {
            id: "vol-guest-name",
            value: getName(),
            placeholder: "Enter your name",
            oninput: (e) => setName(e.target.value.trim()),
          })))
    : null;

  const filterBar = el("div", { class: "filter-bar" },
    el("label", {}, "City scope",
      el("button", {
        type: "button",
        class: "btn btn-sm " + (volFilters.exploreNearby ? "btn-orange" : "btn-secondary"),
        onclick: () => { volFilters.exploreNearby = !volFilters.exploreNearby; renderVolunteerDashboard(); }
      }, icon("globe", 15), volFilters.exploreNearby ? "All Cities (Nearby)" : (user.city || "All Cities"))
    ),
    el("label", {}, "Item Type",
      el("select", {
        onchange: (e) => { volFilters.item = e.target.value; renderVolunteerDashboard(); }
      },
        el("option", { value: "", selected: volFilters.item === "" ? "selected" : null }, "All Items"),
        ...["Blanket", "Jacket", "Sweater"].map(it =>
          el("option", { value: it, selected: volFilters.item === it ? "selected" : null }, it))
      )
    ),
    el("label", {}, "Urgency",
      el("select", {
        onchange: (e) => { volFilters.urgency = e.target.value; renderVolunteerDashboard(); }
      },
        el("option", { value: "", selected: volFilters.urgency === "" ? "selected" : null }, "Any Urgency"),
        ...["High", "Medium", "Low"].map(u =>
          el("option", { value: u, selected: volFilters.urgency === u ? "selected" : null }, u))
      )
    ),
    el("label", {}, "Max Distance",
      el("select", {
        onchange: (e) => { volFilters.maxDistance = e.target.value; renderVolunteerDashboard(); }
      },
        el("option", { value: "", selected: volFilters.maxDistance === "" ? "selected" : null }, "Any Distance"),
        ...[["10", "Within 10 km"], ["25", "Within 25 km"], ["50", "Within 50 km"]].map(([val, lbl]) =>
          el("option", { value: val, selected: volFilters.maxDistance === val ? "selected" : null }, lbl))
      )
    ),
    el("label", {}, "Sort By",
      el("select", {
        onchange: (e) => { volFilters.sort = e.target.value; renderVolunteerDashboard(); }
      },
        el("option", { value: "best", selected: volFilters.sort === "best" ? "selected" : null }, "Best Match"),
        el("option", { value: "distance", selected: volFilters.sort === "distance" ? "selected" : null }, "Distance"))
    )
  );

  const listNode = matches.length
    ? el("div", { class: "list-stack" },
        ...matches.map(m => {
          const urg = (m.urgency || "Medium").toLowerCase();
          return el("div", { class: `row urgency-${urg}` },
            el("div", { style: "flex:1;min-width:240px" },
              el("div", { style: "display:flex;align-items:center;gap:8px;flex-wrap:wrap" },
                el("span", { class: "big" }, `${m.recommendedQty} × ${m.item}`),
                el("span", { class: "pill " + urg }, `${m.urgency} urgency`),
                el("span", { class: "pill available" }, `Available: ${m.availableQty}`)
              ),
              el("div", { class: "meta", style: "margin-top:6px" },
                el("strong", {}, "From: "), pointLink(m.pointAddress),
                m.pointCity ? ` (${m.pointCity})` : ""),
              el("div", { class: "meta" },
                el("strong", {}, "To: "), m.shelter, m.shelterAddress && m.shelterAddress !== m.shelter ? ` — ${m.shelterAddress}` : ""),
              el("div", { class: "meta" },
                (m.distanceKm !== null ? `${m.distanceKm} km · ` : "") + m.explanation)
            ),
            el("div", { class: "who" },
              el("a", {
                class: "btn btn-secondary btn-sm",
                href: directionsLink(m.pointAddress, m.shelterAddress),
                target: "_blank",
                rel: "noopener"
              }, icon("navigation", 14), "Directions"),
              el("button", {
                type: "button",
                class: "btn btn-primary btn-sm",
                onclick: async (ev) => {
                  const btn = ev.currentTarget;
                  const volName = (user.name || getName() || "").trim();
                  if (!volName) {
                    banner("Please enter your name or log in before claiming a pickup.", "err");
                    return;
                  }
                  btn.disabled = true;
                  try {
                    await api(`/bundles/${encodeURIComponent(m.bundleId)}/claim`, "POST", {
                      name: volName,
                      requestId: m.requestId,
                      shelter: m.shelter,
                      volunteerId: user.id || "",
                    });
                    addNotification("Pickup claimed", `${m.recommendedQty} × ${m.item} for ${m.shelter}`);
                    banner("Pickup claimed! Check 'My Pickups' to update delivery status.", "ok");
                    renderVolunteerDashboard();
                  } catch (e) {
                    banner(e.message, "err");
                    btn.disabled = false;
                    renderVolunteerDashboard();
                  }
                }
              }, "Claim Pickup")
            )
          );
        })
      )
    : el("div", { class: "empty" },
        "No matching donation-shelter pairs found for your current filters. ",
        availableBundles.length ? `${availableBundles.length} unlinked bundle(s) are also visible in the Bundles tab.` : "");

  return el("div", {},
    nameBar,
    filterBar,
    el("div", { class: "volunteer-split" },
      el("div", {}, listNode),
      buildMapView(matches, availableBundles, requests, user, false)
    )
  );
}

function buildVolunteerRequestsView(requests, bundles) {
  if (!requests.length) {
    return el("div", { class: "empty" }, "No open shelter requests right now.");
  }

  const urgencyRank = { high: 0, medium: 1, low: 2 };
  const sorted = [...requests].sort((a, b) =>
    (urgencyRank[(a.urgency || "medium").toLowerCase()] ?? 1) - (urgencyRank[(b.urgency || "medium").toLowerCase()] ?? 1)
  );

  return el("div", { class: "list-stack" },
    ...sorted.map(r => {
      const urg = (r.urgency || "Medium").toLowerCase();
      const norm = normalizeItem(r.item);
      const matchingAvail = bundles
        .filter(b => b.status === "available" && normalizeItem(b.item) === norm)
        .reduce((s, b) => s + Number(b.qty || 0), 0);
      const addr = [r.location, r.city, r.state].filter(Boolean).join(", ");

      return el("div", { class: `row urgency-${urg}` },
        el("div", { style: "flex:1;min-width:240px" },
          el("div", { style: "display:flex;align-items:center;gap:8px;flex-wrap:wrap" },
            el("span", { class: "big" }, `${r.qty} × ${r.item}`),
            el("span", { class: "pill " + urg }, `${r.urgency || "Medium"} urgency`),
            el("span", { class: "pill " + (matchingAvail > 0 ? "available" : "claimed") },
              matchingAvail > 0 ? `${matchingAvail} available nearby` : "Needs donor stock")
          ),
          el("div", { class: "meta", style: "margin-top:6px" },
            el("strong", {}, "Shelter: "), r.shelter, addr ? ` — ${addr}` : ""),
          r.requiredBy ? el("div", { class: "meta" }, `Needed by: ${r.requiredBy}`) : null
        ),
        el("div", { class: "who" },
          el("button", {
            type: "button",
            class: "btn btn-primary btn-sm",
            onclick: () => {
              volFilters.item = r.item ? r.item.charAt(0).toUpperCase() + r.item.slice(1).toLowerCase() : "";
              volFilters.exploreNearby = true;
              volunteerTab = "matches";
              renderVolunteerDashboard();
            }
          }, icon("sparkles", 14), "View Matches")
        )
      );
    })
  );
}

function buildMyPickupsView(myPickups, myName) {
  if (!myName) {
    return el("div", { class: "empty" }, "Enter your name or log in to see your claimed pickups.");
  }
  if (!myPickups.length) {
    return el("div", { class: "empty" }, "You haven't claimed any pickups yet. Visit 'Matched Pickups' to claim one.");
  }

  return el("div", { class: "list-stack" },
    ...myPickups.map(b =>
      el("div", { class: `row status-${b.status}` },
        el("div", {},
          el("div", { class: "big" }, `${b.qty} × ${b.item}`),
          el("div", { class: "meta" },
            "Pickup at ", pointLink(b.point),
            b.forShelter ? ` → Deliver to ${b.forShelter}` : ""),
          b.requestWarning ? el("div", { class: "msg warn", style: "margin-top:8px;margin-bottom:0" }, "WARNING: " + b.requestWarning) : null
        ),
        el("div", { class: "who" },
          el("span", { class: "pill " + b.status }, b.status.replace("_", " ")),
          b.status === "claimed"
            ? el("button", {
                type: "button",
                class: "btn btn-orange btn-sm",
                onclick: async (ev) => {
                  ev.currentTarget.disabled = true;
                  try {
                    await api(`/bundles/${encodeURIComponent(b.id)}/pickup`, "POST", { name: myName });
                    addNotification("Marked as Picked Up", `${b.qty} × ${b.item} from ${b.point}`);
                    banner("Marked as Picked Up!", "ok");
                    renderVolunteerDashboard();
                  } catch (e) {
                    banner(e.status === 404
                      ? "Pickup transition (/pickup) requires redeploying backend/template.yaml. You can still use 'Mark Delivered' directly."
                      : e.message, "err");
                    ev.currentTarget.disabled = false;
                  }
                }
              }, "Mark as Picked Up")
            : null,
          (b.status === "claimed" || b.status === "picked_up")
            ? el("button", {
                type: "button",
                class: "btn btn-terracotta btn-sm",
                onclick: async (ev) => {
                  ev.currentTarget.disabled = true;
                  try {
                    await api(`/bundles/${encodeURIComponent(b.id)}/deliver`, "POST", { name: myName });
                    addNotification("Delivery completed", `${b.qty} × ${b.item} delivered${b.forShelter ? " to " + b.forShelter : ""}`);
                    banner("Marked as Delivered. Thank you!", "ok");
                    renderVolunteerDashboard();
                  } catch (e) {
                    banner(e.message, "err");
                    ev.currentTarget.disabled = false;
                  }
                }
              }, "Mark as Delivered")
            : null
        )
      )
    )
  );
}

function buildMapView(matches, bundles, requests, user, fullWidth) {
  const hasCoords = matches.some(m => m.bundle?.lat && m.bundle?.lng) ||
    bundles.some(b => b.lat && b.lng) ||
    requests.some(r => r.lat && r.lng);

  return el("div", { class: "card" },
    el("div", { style: "display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px" },
      el("h3", { style: "margin:0" }, "Route & Location Map"),
      el("div", { class: "map-legend", style: "margin:0" },
        el("span", {}, el("span", { class: "dot dot-green" }), "Collection Points"),
        el("span", {}, el("span", { class: "dot dot-red" }), "Shelters")
      )
    ),
    !hasCoords
      ? el("p", { class: "meta", style: "margin-bottom:10px" },
          "Live records without saved GPS coordinates use address-based Google Maps links on each card.")
      : null,
    el("div", { id: "volunteer-map", class: "map-box", style: fullWidth ? "height:500px" : "height:420px" })
  );
}

function initVolunteerLeafletMap(matches, bundles, requests) {
  const container = document.getElementById("volunteer-map");
  if (!container || typeof window.L === "undefined") return;

  if (activeLeafletMap) {
    activeLeafletMap.remove();
    activeLeafletMap = null;
  }

  const map = L.map(container).setView([20.5937, 78.9629], 5);
  activeLeafletMap = map;

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);

  const bounds = [];

  for (const b of bundles) {
    const lat = Number(b.lat), lng = Number(b.lng);
    if (!lat || !lng) continue;
    bounds.push([lat, lng]);
    L.circleMarker([lat, lng], {
      radius: 8, color: "#164B35", fillColor: "#164B35", fillOpacity: 0.85
    }).addTo(map).bindPopup(`<b>${b.point}</b><br>${b.qty} × ${b.item} (${b.status})`);
  }

  for (const r of requests) {
    const lat = Number(r.lat), lng = Number(r.lng);
    if (!lat || !lng) continue;
    bounds.push([lat, lng]);
    L.circleMarker([lat, lng], {
      radius: 8, color: "#B94732", fillColor: "#B94732", fillOpacity: 0.85
    }).addTo(map).bindPopup(`<b>${r.shelter}</b><br>Needs ${r.qty} × ${r.item}`);
  }

  for (const m of matches) {
    const bLat = Number(m.bundle?.lat), bLng = Number(m.bundle?.lng);
    const rLat = Number(m.request?.lat), rLng = Number(m.request?.lng);
    if (bLat && bLng && rLat && rLng) {
      L.polyline([[bLat, bLng], [rLat, rLng]], { color: "#164B35", weight: 3, dashArray: "6 6" }).addTo(map);
    }
  }

  if (bounds.length) {
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
  }
}
