// Role-based Signup, Login, and Profile views

function renderSignup(initialRole = "donor") {
  const app = document.getElementById("app");
  let selectedRole = ["donor", "volunteer", "shelter"].includes(initialRole) ? initialRole : "donor";

  const roleExtrasHost = el("div", { class: "form-grid" });

  function renderRoleExtras() {
    if (selectedRole === "donor") {
      roleExtrasHost.replaceChildren(
        el("label", {}, "Organisation or individual name (optional)",
          el("input", { name: "orgName", type: "text", placeholder: "e.g., Community Helpers or Personal" })),
        el("label", {}, "Preferred donation type (optional)",
          el("select", { name: "preferredType" },
            el("option", { value: "" }, "Any winter essential"),
            el("option", { value: "Blanket" }, "Blankets"),
            el("option", { value: "Jacket" }, "Jackets"),
            el("option", { value: "Sweater" }, "Sweaters"),
            el("option", { value: "Other" }, "Other")))
      );
    } else if (selectedRole === "volunteer") {
      roleExtrasHost.replaceChildren(
        el("label", {}, "Availability *",
          el("select", { name: "availability", required: "" },
            el("option", { value: "" }, "Select availability"),
            el("option", { value: "Weekdays" }, "Weekdays"),
            el("option", { value: "Weekends" }, "Weekends"),
            el("option", { value: "Evenings" }, "Evenings"),
            el("option", { value: "Flexible" }, "Flexible / Any time"))),
        el("label", {}, "Preferred service area (optional)",
          el("input", { name: "preferredArea", type: "text", placeholder: "e.g., Kothrud, Shivajinagar" }))
      );
    } else {
      roleExtrasHost.replaceChildren(
        el("label", {}, "Shelter / Organisation Name *",
          el("input", { name: "shelterName", type: "text", required: "", placeholder: "e.g., Hope Shelter Home" })),
        el("label", {}, "Complete Address *",
          el("input", { name: "address", type: "text", required: "", placeholder: "Street, locality, pincode" }))
      );
    }
  }

  const tabs = ["donor", "volunteer", "shelter"].map(role => {
    const btn = el("button", {
      type: "button",
      class: "role-tab" + (role === selectedRole ? " active" : ""),
      "data-role": role,
      onclick: () => {
        selectedRole = role;
        tabs.forEach(t => t.classList.toggle("active", t.dataset.role === selectedRole));
        renderRoleExtras();
      },
    }, role.charAt(0).toUpperCase() + role.slice(1));
    return btn;
  });

  renderRoleExtras();

  const form = el("form", { class: "form-grid" },
    el("label", {}, "Full Name *",
      el("input", { name: "name", type: "text", required: "", placeholder: "Enter your full name" })),
    el("div", { class: "form-row" },
      el("label", {}, "Email Address *",
        el("input", { name: "email", type: "email", required: "", placeholder: "you@example.com" })),
      el("label", {}, "Contact Number *",
        el("input", { name: "phone", type: "tel", required: "", placeholder: "+91 98765 43210" }))
    ),
    el("label", {}, "Password * (min 8 chars, include letter & number)",
      el("input", { name: "password", type: "password", required: "", minlength: "8", placeholder: "Create a strong password" })),
    el("div", { class: "form-row" },
      el("label", {}, "City *",
        el("input", { name: "city", type: "text", required: "", placeholder: "e.g., Pune" })),
      el("label", {}, "State *",
        el("input", { name: "state", type: "text", required: "", placeholder: "e.g., Maharashtra" }))
    ),
    roleExtrasHost,
    el("button", { type: "submit", class: "btn btn-primary" }, "Create Account")
  );

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    banner("", "ok", "auth-banner");
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    payload.role = selectedRole;

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email.trim())) {
      banner("Please enter a valid email address.", "err", "auth-banner");
      return;
    }
    if (!/^[0-9+\-\s()]{7,20}$/.test(payload.phone.trim())) {
      banner("Please enter a valid contact number.", "err", "auth-banner");
      return;
    }
    if (payload.password.length < 8 || !/[A-Za-z]/.test(payload.password) || !/\d/.test(payload.password)) {
      banner("Password must be at least 8 characters and include a letter and a number.", "err", "auth-banner");
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      const res = await api("/auth/signup", "POST", payload);
      setSession(res);
      addNotification("Welcome to Blanket Run", `Signed up as ${res.user.role} in ${res.user.city}.`);
      location.hash = `#${res.user.role}`;
    } catch (e) {
      if (e.status === 404) {
        banner("Auth endpoint (/auth/signup) is not deployed on the AWS API Gateway yet. Run `sam deploy` in backend/ to enable accounts, or use Bundles / Shelter Requests directly.", "err", "auth-banner");
      } else {
        banner(e.message, "err", "auth-banner");
      }
    } finally {
      submitBtn.disabled = false;
    }
  });

  app.replaceChildren(
    el("div", { class: "auth-wrap" },
      el("div", { class: "auth-card" },
        el("h2", {}, "Create your account"),
        el("p", { class: "meta", style: "margin-bottom:18px" }, "Choose your role and enter your details."),
        el("div", { id: "auth-banner" }),
        el("div", { class: "role-tabs" }, ...tabs),
        form,
        el("p", { class: "meta", style: "margin-top:16px;text-align:center" },
          "Already have an account? ", el("a", { href: "#login" }, "Log In"))
      )
    )
  );
  refreshIcons();
}

function renderLogin() {
  const app = document.getElementById("app");
  const form = el("form", { class: "form-grid" },
    el("label", {}, "Email Address",
      el("input", { name: "email", type: "email", required: "", placeholder: "you@example.com" })),
    el("label", {}, "Password",
      el("input", { name: "password", type: "password", required: "", placeholder: "Enter your password" })),
    el("button", { type: "submit", class: "btn btn-primary" }, "Log In")
  );

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    banner("", "ok", "auth-banner");
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      const res = await api("/auth/login", "POST", payload);
      setSession(res);
      addNotification("Signed in", `Logged in as ${res.user.name} (${res.user.role}).`);
      location.hash = `#${res.user.role}`;
    } catch (e) {
      if (e.status === 404) {
        banner("Auth endpoint (/auth/login) is not deployed on the AWS API Gateway yet. Run `sam deploy` in backend/ to enable login.", "err", "auth-banner");
      } else {
        banner(e.message, "err", "auth-banner");
      }
    } finally {
      submitBtn.disabled = false;
    }
  });

  app.replaceChildren(
    el("div", { class: "auth-wrap" },
      el("div", { class: "auth-card" },
        el("h2", {}, "Welcome back"),
        el("p", { class: "meta", style: "margin-bottom:18px" }, "Log in to access your Blanket Run dashboard."),
        el("div", { id: "auth-banner" }),
        form,
        el("p", { class: "meta", style: "margin-top:16px;text-align:center" },
          "New to Blanket Run? ", el("a", { href: "#signup" }, "Create an account"))
      )
    )
  );
  refreshIcons();
}

function renderProfilePanel(user) {
  const form = el("form", { class: "card form-grid" },
    el("h3", {}, "Profile Settings"),
    el("div", { id: "profile-banner" }),
    el("div", { class: "form-row" },
      el("label", {}, "Full Name", el("input", { name: "name", value: user.name || "", required: "" })),
      el("label", {}, "Contact Number", el("input", { name: "phone", value: user.phone || "", required: "" }))
    ),
    el("div", { class: "form-row" },
      el("label", {}, "City", el("input", { name: "city", value: user.city || "", required: "" })),
      el("label", {}, "State", el("input", { name: "state", value: user.state || "", required: "" }))
    ),
    ...(user.role === "volunteer"
      ? [el("div", { class: "form-row" },
          el("label", {}, "Availability", el("input", { name: "availability", value: user.availability || "" })),
          el("label", {}, "Preferred Service Area", el("input", { name: "preferredArea", value: user.preferredArea || "" })))]
      : []),
    ...(user.role === "shelter"
      ? [el("div", { class: "form-row" },
          el("label", {}, "Shelter / Organisation Name", el("input", { name: "shelterName", value: user.shelterName || "" })),
          el("label", {}, "Complete Address", el("input", { name: "address", value: user.address || "" })))]
      : []),
    ...(user.role === "donor"
      ? [el("div", { class: "form-row" },
          el("label", {}, "Organisation / Individual Name", el("input", { name: "orgName", value: user.orgName || "" })),
          el("label", {}, "Preferred Donation Type", el("input", { name: "preferredType", value: user.preferredType || "" })))]
      : []),
    el("div", {}, el("button", { type: "submit", class: "btn btn-primary" }, "Save Profile"))
  );

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await api("/auth/profile", "POST", payload);
      const session = getSession();
      setSession({ ...session, user: res.user });
      banner("Profile updated.", "ok", "profile-banner");
    } catch (e) {
      banner(e.message, "err", "profile-banner");
    } finally {
      btn.disabled = false;
    }
  });

  return form;
}

function renderDashboardShell({ role, user, activeTab, navItems, onTabChange, content, extraTopbar = null }) {
  const app = document.getElementById("app");
  const notifs = getNotifications();
  const unreadCount = notifs.filter(n => !n.read).length;
  let drawerOpen = false;

  const drawer = el("div", { class: "notif-drawer", style: "display:none" });
  function renderDrawer() {
    const list = getNotifications();
    drawer.replaceChildren(
      el("div", { style: "display:flex;justify-content:space-between;align-items:center;margin-bottom:8px" },
        el("strong", {}, "Notifications"),
        el("button", {
          type: "button",
          class: "btn btn-secondary btn-sm",
          onclick: () => { markAllNotificationsRead(); renderDrawer(); countBadge.textContent = "0"; }
        }, "Mark read")
      ),
      ...(list.length
        ? list.map(n => el("div", { class: "notif-item" },
            el("div", { style: "font-weight:600" }, n.title),
            n.detail ? el("div", { class: "meta" }, n.detail) : null,
            el("div", { class: "meta" }, n.time)))
        : [el("p", { class: "meta" }, "No notifications yet.")])
    );
  }

  const countBadge = el("span", { class: "notif-count" }, String(unreadCount));
  const notifWrap = el("div", { class: "notif-wrap" },
    el("button", {
      type: "button",
      class: "notif-btn",
      onclick: () => {
        drawerOpen = !drawerOpen;
        if (drawerOpen) renderDrawer();
        drawer.style.display = drawerOpen ? "block" : "none";
      }
    }, icon("bell", 18), countBadge),
    drawer
  );

  const sidebar = el("aside", { class: "sidebar" },
    el("div", {},
      el("div", { class: "sidebar-role" },
        el("small", {}, `${role} portal`),
        el("strong", {}, user.name || "Guest")
      ),
      el("nav", { class: "side-nav" },
        ...navItems.map(([id, ic, label]) =>
          el("button", {
            type: "button",
            class: "side-link" + (activeTab === id ? " active" : ""),
            onclick: () => onTabChange(id),
          }, icon(ic, 18), label)
        )
      )
    ),
    el("button", {
      type: "button",
      class: "side-link",
      onclick: () => { clearSession(); location.hash = "#home"; route(); }
    }, icon("log-out", 18), "Logout")
  );

  const main = el("section", { class: "dash-main" },
    el("div", { class: "dash-topbar" },
      el("div", {},
        el("h1", {}, navItems.find(n => n[0] === activeTab)?.[2] || "Dashboard"),
        el("div", { class: "meta" }, `${user.city ? user.city + (user.state ? ", " + user.state : "") : "Location not set"}`)
      ),
      el("div", { class: "who" }, extraTopbar, notifWrap)
    ),
    el("div", { id: "banner" }),
    content
  );

  app.replaceChildren(el("div", { class: "dash-shell" }, sidebar, main));
  refreshIcons();
}
