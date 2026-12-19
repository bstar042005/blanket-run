// Donor Dashboard: Collection Points, Add Donation, My Donations, Profile

let donorTab = "overview";
let donorSelectedPoint = null;
let donorExploreAll = false;
let donorSearch = "";

async function renderDonorDashboard() {
  const session = getSession();
  const user = session?.user || { name: getName() || "Donor", city: "", state: "", role: "donor" };

  let bundles = [];
  let points = [];
  try {
    const [bRes, pRes] = await Promise.all([
      api("/bundles"),
      api("/collection-points").catch(() => []),
    ]);
    bundles = Array.isArray(bRes) ? bRes : (bRes?.value || []);
    points = Array.isArray(pRes) ? pRes : [];
  } catch (e) {
    // handled inside views
  }

  // Merge collection points derived from existing bundles so real inventory always shows
  const pointMap = new Map();
  for (const p of points) {
    pointMap.set(p.name.toLowerCase(), p);
  }
  for (const b of bundles) {
    const key = String(b.point || "").trim().toLowerCase();
    if (key && !pointMap.has(key)) {
      pointMap.set(key, {
        id: b.collectionPointId || key,
        name: b.point,
        address: b.address || b.point,
        city: b.city || "",
        state: b.state || "",
      });
    }
  }
  const allPoints = Array.from(pointMap.values());
  const myDonations = bundles.filter(b =>
    (user.id && b.donorId === user.id) ||
    (user.name && (b.donorName === user.name || !b.donorName))
  );

  const navItems = [
    ["overview", "layout-dashboard", "Dashboard"],
    ["points", "map-pin", "Collection Points"],
    ["donate", "plus-circle", "Add Donation"],
    ["history", "package-check", "My Donations"],
    ["profile", "user", "Profile"],
  ];

  let content;
  if (donorTab === "points") content = buildCollectionPointsView(allPoints, bundles, user);
  else if (donorTab === "donate") content = buildAddDonationView(allPoints, user);
  else if (donorTab === "history") content = buildMyDonationsView(myDonations);
  else if (donorTab === "profile") content = session?.user ? renderProfilePanel(user) : el("div", { class: "card" }, "Log in to edit your profile.");
  else content = buildDonorOverview(myDonations, allPoints, user);

  renderDashboardShell({
    role: "donor",
    user,
    activeTab: donorTab,
    navItems,
    onTabChange: (t) => { donorTab = t; renderDonorDashboard(); },
    content,
  });
}

function buildDonorOverview(myDonations, allPoints, user) {
  const totals = computeImpact(myDonations);
  return el("div", {},
    el("div", { class: "impact" }, ...impactCards(totals)),
    el("div", { class: "grid-2" },
      el("div", { class: "card" },
        el("h3", {}, "Donate Warm Clothing"),
        el("p", { class: "meta" }, "Select a nearby collection point or enter a custom pickup location."),
        el("div", { class: "who", style: "margin-top:14px" },
          el("button", { type: "button", class: "btn btn-primary", onclick: () => { donorTab = "donate"; renderDonorDashboard(); } },
            icon("plus-circle", 18), "Add Donation"),
          el("button", { type: "button", class: "btn btn-secondary", onclick: () => { donorTab = "points"; renderDonorDashboard(); } },
            icon("map-pin", 18), "Browse Collection Points")
        )
      ),
      el("div", { class: "card" },
        el("h3", {}, "Recent Donations"),
        myDonations.length
          ? el("div", { class: "list-stack", style: "margin-top:10px" },
              ...myDonations.slice(0, 3).map(b =>
                el("div", { class: "row status-" + b.status },
                  el("div", {},
                    el("div", { class: "big" }, `${b.qty} × ${b.item}`),
                    el("div", { class: "meta" }, `At ${b.point}`)),
                  el("span", { class: "pill " + b.status }, b.status.replace("_", " "))
                )
              ))
          : el("p", { class: "meta" }, "No donations submitted yet.")
      )
    )
  );
}

function buildCollectionPointsView(allPoints, bundles, user) {
  const userCity = (user.city || "").trim().toLowerCase();
  const filtered = allPoints.filter(p => {
    const pCity = (p.city || "").trim().toLowerCase();
    if (!donorExploreAll && userCity && pCity && pCity !== userCity) return false;
    if (donorSearch) {
      const q = donorSearch.toLowerCase();
      return `${p.name} ${p.address} ${p.city}`.toLowerCase().includes(q);
    }
    return true;
  });

  const searchInput = el("input", {
    type: "search",
    placeholder: "Search by city or collection point name...",
    value: donorSearch,
    oninput: (e) => { donorSearch = e.target.value; renderDonorDashboard(); },
  });

  const exploreBtn = el("button", {
    type: "button",
    class: "btn btn-secondary",
    onclick: () => { donorExploreAll = !donorExploreAll; renderDonorDashboard(); },
  }, icon("globe", 16), donorExploreAll ? "Filter to My City" : "Explore Nearby Cities");

  const otherBtn = el("button", {
    type: "button",
    class: "btn btn-orange",
    onclick: () => { donorSelectedPoint = "__other__"; donorTab = "donate"; renderDonorDashboard(); },
  }, icon("map-pin-plus", 16), "Other Location");

  return el("div", {},
    el("div", { class: "filter-bar" },
      el("label", {}, "Search locations", searchInput),
      exploreBtn,
      otherBtn
    ),
    filtered.length
      ? el("div", { class: "grid-2" },
          ...filtered.map(p => {
            const availCount = bundles
              .filter(b => String(b.point).toLowerCase() === String(p.name).toLowerCase() && b.status === "available")
              .reduce((s, b) => s + Number(b.qty || 0), 0);
            return el("div", { class: "card" },
              el("div", { class: "big" }, p.name),
              el("div", { class: "meta" }, p.address || "Address on file"),
              p.city ? el("div", { class: "meta" }, `${p.city}${p.state ? ", " + p.state : ""}`) : null,
              el("div", { class: "meta", style: "margin-top:6px" }, `Available items here: ${availCount}`),
              el("div", { class: "who", style: "margin-top:12px" },
                el("button", {
                  type: "button",
                  class: "btn btn-primary btn-sm",
                  onclick: () => { donorSelectedPoint = p; donorTab = "donate"; renderDonorDashboard(); }
                }, "Select Collection Point"),
                el("a", {
                  class: "btn btn-secondary btn-sm",
                  href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(`${p.name} ${p.address || ""} ${p.city || ""}`),
                  target: "_blank",
                  rel: "noopener"
                }, "Map")
              )
            );
          })
        )
      : el("div", { class: "empty" },
          "No collection points match your filter. Try 'Explore Nearby Cities' or choose 'Other Location'.")
  );
}

function buildAddDonationView(allPoints, user) {
  const isOtherInitially = donorSelectedPoint === "__other__" || allPoints.length === 0;
  let useOther = isOtherInitially;

  const pointSelect = el("select", { name: "pointSelect" },
    ...allPoints.map(p => el("option", {
      value: p.name,
      selected: donorSelectedPoint && donorSelectedPoint !== "__other__" && donorSelectedPoint.name === p.name ? "selected" : null
    }, `${p.name}${p.city ? " (" + p.city + ")" : ""}`)),
    el("option", { value: "__other__", selected: useOther ? "selected" : null }, "Other Location (specify custom place)")
  );

  const otherFields = el("div", { class: "card", style: `background:var(--cream);display:${useOther ? "grid" : "none"};gap:12px` },
    el("h4", {}, "Other Location Details"),
    el("div", { class: "form-row" },
      el("label", {}, "Location Name *", el("input", { name: "otherName", placeholder: "e.g., Sunrise Apartments Gate" })),
      el("label", {}, "Landmark (optional)", el("input", { name: "landmark", placeholder: "Near City Park" }))
    ),
    el("label", {}, "Complete Address *", el("input", { name: "otherAddress", placeholder: "Street, locality" })),
    el("div", { class: "form-row" },
      el("label", {}, "City *", el("input", { name: "otherCity", value: user.city || "" })),
      el("label", {}, "State *", el("input", { name: "otherState", value: user.state || "" }))
    )
  );

  pointSelect.addEventListener("change", () => {
    useOther = pointSelect.value === "__other__";
    otherFields.style.display = useOther ? "grid" : "none";
  });

  const itemSelect = el("select", { name: "itemType", required: "" },
    el("option", { value: "Blanket" }, "Blanket"),
    el("option", { value: "Jacket" }, "Jacket"),
    el("option", { value: "Sweater" }, "Sweater"),
    el("option", { value: "Other" }, "Other")
  );
  const customItemWrap = el("label", { style: "display:none" }, "Specify Item Name *",
    el("input", { name: "customItem", type: "text", placeholder: "e.g., Thermal Shawls" }));

  itemSelect.addEventListener("change", () => {
    customItemWrap.style.display = itemSelect.value === "Other" ? "grid" : "none";
  });

  const form = el("form", { class: "card form-grid" },
    el("h3", {}, "Submit a Donation"),
    el("div", { class: "form-row" },
      el("label", {}, "Item Type *", itemSelect),
      el("label", {}, "Quantity *", el("input", { name: "qty", type: "number", min: "1", max: "10000", step: "1", required: "", placeholder: "e.g., 10" }))
    ),
    customItemWrap,
    el("label", {}, "Collection Point *", pointSelect),
    otherFields,
    el("div", { class: "form-row" },
      el("label", {}, "Description (optional)", el("input", { name: "description", placeholder: "Clean, packed in 2 bags" })),
      el("label", {}, "Preferred Pickup Date (optional)", el("input", { name: "pickupDate", type: "date" }))
    ),
    el("div", {}, el("button", { type: "submit", class: "btn btn-primary" }, icon("check", 18), "Submit Donation"))
  );

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const item = fd.get("itemType") === "Other" ? String(fd.get("customItem") || "").trim() : String(fd.get("itemType"));
    const qty = Number(fd.get("qty"));
    if (!item || !Number.isInteger(qty) || qty <= 0) {
      banner("Please choose an item and enter a valid whole-number quantity.", "err");
      return;
    }

    let pointName = String(fd.get("pointSelect") || "");
    let city = user.city || "";
    let state = user.state || "";
    let address = "";
    let landmark = "";
    let collectionPointId = "";

    if (pointName === "__other__") {
      pointName = String(fd.get("otherName") || "").trim();
      address = String(fd.get("otherAddress") || "").trim();
      city = String(fd.get("otherCity") || "").trim();
      state = String(fd.get("otherState") || "").trim();
      landmark = String(fd.get("landmark") || "").trim();
      if (!pointName || !address || !city || !state) {
        banner("Please complete all required fields for Other Location.", "err");
        return;
      }
      // Best-effort save of the custom collection point
      try {
        const cp = await api("/collection-points", "POST", { name: pointName, address, city, state, landmark });
        collectionPointId = cp.id || "";
      } catch (e) {}
    } else {
      const found = allPoints.find(p => p.name === pointName);
      if (found) {
        collectionPointId = found.id || "";
        city = found.city || city;
        state = found.state || state;
        address = found.address || pointName;
      }
    }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await api("/bundles", "POST", {
        point: pointName,
        item,
        qty,
        donorId: user.id || "",
        donorName: user.name || "",
        collectionPointId,
        city,
        state,
        address,
        landmark,
        description: String(fd.get("description") || "").trim(),
        pickupDate: String(fd.get("pickupDate") || "").trim(),
      });
      addNotification("Donation submitted", `${qty} × ${item} at ${pointName}`);
      donorSelectedPoint = null;
      banner("Donation submitted and available for volunteer matching!", "ok");
      form.reset();
      donorTab = "history";
      renderDonorDashboard();
    } catch (e) {
      banner(e.message, "err");
    } finally {
      btn.disabled = false;
    }
  });

  return form;
}

function buildMyDonationsView(myDonations) {
  if (!myDonations.length) {
    return el("div", { class: "empty" }, "You haven't submitted any donations yet.");
  }
  return el("div", { class: "list-stack" },
    ...myDonations.map(b =>
      el("div", { class: "row status-" + b.status },
        el("div", {},
          el("div", { class: "big" }, `${b.qty} × ${b.item}`),
          el("div", { class: "meta" }, `ID: ${b.id.slice(0, 8)} · At `, pointLink(b.point), ` · ${formatDate(b.createdAt)}`),
          b.claimedBy ? el("div", { class: "meta" }, `Assigned to volunteer: ${b.claimedBy}${b.forShelter ? " → " + b.forShelter : ""}`) : null
        ),
        el("span", { class: "pill " + b.status }, b.status.replace("_", " "))
      )
    )
  );
}
