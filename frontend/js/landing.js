// Navbar, Footer, and Landing Page views

function renderHeader(activeView) {
  const host = document.getElementById("site-header");
  const session = getSession();
  const user = session?.user;

  const nav = el("header", { class: "navbar", id: "navbar" },
    el("div", { class: "navbar-inner" },
      el("a", { class: "brand", href: "#home" },
        el("span", { class: "brand-mark" }, icon("heart-handshake", 20)),
        "Blanket Run"
      ),
      el("button", {
        class: "nav-toggle",
        type: "button",
        "aria-label": "Toggle menu",
        onclick: () => nav.classList.toggle("open"),
      }, icon("menu", 20)),
      el("nav", { class: "nav-links" },
        el("a", { class: "nav-link" + (activeView === "home" ? " active" : ""), href: "#home" }, "Home"),
        el("a", { class: "nav-link" + (activeView === "how-it-works" ? " active" : ""), href: "#how-it-works" }, "How It Works"),
        el("a", { class: "nav-link" + (activeView === "about" ? " active" : ""), href: "#about" }, "About"),
        el("a", { class: "nav-link" + (activeView === "bundles" ? " active" : ""), href: "#bundles" }, "Bundles"),
        el("a", { class: "nav-link" + (activeView === "requests" ? " active" : ""), href: "#requests" }, "Shelter Requests")
      ),
      el("div", { class: "nav-actions" },
        ...(user
          ? [
              el("a", { class: "btn btn-primary btn-sm", href: `#${user.role}` },
                icon("layout-dashboard", 16), `${user.role.charAt(0).toUpperCase() + user.role.slice(1)} Dashboard`),
              el("button", {
                class: "btn btn-secondary btn-sm",
                type: "button",
                onclick: () => { clearSession(); location.hash = "#home"; route(); }
              }, "Logout")
            ]
          : [
              el("a", { class: "btn btn-secondary btn-sm", href: "#login" }, "Log In"),
              el("a", { class: "btn btn-primary btn-sm", href: "#signup" }, "Sign Up")
            ])
      )
    )
  );

  host.replaceChildren(nav);
}

function renderFooter() {
  const host = document.getElementById("site-footer");
  host.replaceChildren(
    el("footer", { class: "footer" },
      el("div", { class: "container" },
        el("div", { class: "footer-grid" },
          el("div", {},
            el("h4", {}, "Blanket Run"),
            el("p", {}, "Together, we can make every winter warmer by connecting donors, collection points, volunteers, and shelters.")
          ),
          el("div", { class: "footer-links" },
            el("h4", {}, "Explore"),
            el("a", { href: "#home" }, "Home"),
            el("a", { href: "#how-it-works" }, "How It Works"),
            el("a", { href: "#about" }, "About"),
            el("a", { href: "#about" }, "FAQ")
          ),
          el("div", { class: "footer-links" },
            el("h4", {}, "Get Involved"),
            el("a", { href: "#signup?role=donor" }, "Donate Blankets"),
            el("a", { href: "#signup?role=volunteer" }, "Volunteer Pickup"),
            el("a", { href: "#signup?role=shelter" }, "Shelter Registration")
          ),
          el("div", { class: "footer-links" },
            el("h4", {}, "Contact"),
            el("a", { href: "mailto:hello@blanketrun.org" }, "hello@blanketrun.org"),
            el("a", { href: "https://github.com/bstar042005/blanket-run", target: "_blank", rel: "noopener" }, "GitHub Repository")
          )
        ),
        el("div", { class: "footer-bottom" },
          el("span", {}, "© 2026 Blanket Run. Community Winter Relief Coordination."),
          el("span", {}, "Built for Donors, Collection Points, Volunteers & Shelters")
        )
      )
    )
  );
}

async function loadLandingImpact() {
  const box = document.getElementById("impact");
  if (!box) return;
  try {
    const response = await api("/bundles");
    const items = Array.isArray(response) ? response : (response?.value || []);
    box.replaceChildren(...impactCards(computeImpact(items)));
  } catch (e) {
    // keep placeholder dashes if offline
  }
}

function renderLanding(scrollTarget = null) {
  const app = document.getElementById("app");
  const session = getSession();
  const startHref = session?.user ? `#${session.user.role}` : "#signup";

  const hero = el("section", { class: "hero" },
    el("div", { class: "container hero-grid" },
      el("div", {},
        el("h1", {}, "Warm blankets, to the right place."),
        el("p", { class: "lead" },
          "We connect donors, collection points, volunteers, and shelters to make sure every blanket and jacket reaches someone who needs it."),
        el("div", { class: "hero-cta" },
          el("a", { class: "btn btn-primary", href: startHref }, "Get Started", icon("arrow-right", 18)),
          el("a", { class: "btn btn-secondary", href: "#how-it-works" }, "Learn More")
        ),
        el("div", { id: "impact", class: "impact", "aria-live": "polite" },
          ...impactCards({ delivered: "–", available: "–", claimed: "–" }))
      ),
      el("div", { class: "hero-image-wrap" },
        el("img", {
          src: "public/images/hero-donation.jpg",
          alt: "Volunteers and donors exchanging folded warm blankets outside a community collection center",
        })
      )
    )
  );

  const flowSteps = [
    ["step-1", "users", "Step 1 · Donors", "Donors", "People donate blankets and jackets."],
    ["step-2", "package", "Step 2 · Collection Points", "Collection Points", "Donations are stored at nearby collection points."],
    ["step-3", "truck", "Step 3 · Volunteers", "Volunteers", "Volunteers claim pickups and arrange deliveries."],
    ["step-4", "home", "Step 4 · Shelters", "Shelters", "Shelters receive items and help people in need."],
  ];

  const howItWorks = el("section", { class: "section section-white", id: "section-how-it-works" },
    el("div", { class: "container" },
      el("div", { class: "section-header" },
        el("h2", {}, "How It Works"),
        el("p", {}, "A simple four-step coordination chain from generous donors to local shelters.")
      ),
      el("div", { class: "flow-grid" },
        ...flowSteps.map(([cls, ic, badge, title, desc]) =>
          el("div", { class: `flow-step ${cls}` },
            el("div", { class: "flow-icon" }, icon(ic, 24)),
            el("div", { class: "flow-badge" }, badge),
            el("h3", {}, title),
            el("p", {}, desc)
          )
        )
      )
    )
  );

  const stories = [
    ["public/images/collect-donations.jpg", "People folding warm blankets and winter coats at a collection table", "Collect", "Donors contribute warm clothing."],
    ["public/images/coordinate-volunteers.jpg", "Volunteers organizing labeled boxes of blankets into a delivery van", "Coordinate", "Donations are organised for pickup."],
    ["public/images/deliver-blankets.jpg", "Volunteers carrying bundles of blankets to a shelter entrance", "Deliver", "Volunteers deliver the items."],
    ["public/images/community-impact.jpg", "Shelter staff warmly distributing folded blankets to community members", "Impact", "Shelters distribute essentials to people in need."],
  ];

  const storytelling = el("section", { class: "section" },
    el("div", { class: "container" },
      el("div", { class: "section-header" },
        el("h2", {}, "From Generosity to Warmth"),
        el("p", {}, "Every donation is tracked from drop-off to shelter delivery.")
      ),
      el("div", { class: "story-grid" },
        ...stories.map(([src, alt, title, desc]) =>
          el("article", { class: "story-card" },
            el("img", { src, alt, loading: "lazy" }),
            el("div", { class: "story-body" },
              el("h3", {}, title),
              el("p", {}, desc)
            )
          )
        )
      )
    )
  );

  const joinSection = el("section", { class: "section section-white" },
    el("div", { class: "container" },
      el("div", { class: "section-header" },
        el("h2", {}, "Join Blanket Run"),
        el("p", {}, "Choose your role to get started and help coordinate winter relief.")
      ),
      el("div", { class: "roles-grid" },
        el("div", { class: "role-card role-donor" },
          el("div", {},
            el("div", { class: "role-icon" }, icon("gift", 24)),
            el("h3", {}, "I'm a Donor"),
            el("p", {}, "Donate blankets and jackets at collection points.")
          ),
          el("a", { class: "btn btn-primary", href: "#signup?role=donor" }, "Sign up as Donor")
        ),
        el("div", { class: "role-card role-volunteer" },
          el("div", {},
            el("div", { class: "role-icon" }, icon("truck", 24)),
            el("h3", {}, "I'm a Volunteer"),
            el("p", {}, "Claim pickups and deliver donations to shelters.")
          ),
          el("a", { class: "btn btn-orange", href: "#signup?role=volunteer" }, "Sign up as Volunteer")
        ),
        el("div", { class: "role-card role-shelter" },
          el("div", {},
            el("div", { class: "role-icon" }, icon("home", 24)),
            el("h3", {}, "I'm a Shelter"),
            el("p", {}, "Request items needed for your shelter.")
          ),
          el("a", { class: "btn btn-terracotta", href: "#signup?role=shelter" }, "Sign up as Shelter")
        )
      )
    )
  );

  const aboutSection = el("section", { class: "section", id: "section-about" },
    el("div", { class: "container about-grid" },
      el("div", {},
        el("h2", {}, "About Blanket Run"),
        el("p", { class: "lead" },
          "Winter relief often fails not from a lack of generosity, but from a lack of coordination. Blanket Run keeps collection point inventory, shelter requests, and volunteer pickups synchronized."),
        el("p", { class: "meta" },
          "Using atomic conditional database writes on AWS DynamoDB, two volunteers can never claim the same bundle simultaneously, and shelters receive accurate fulfillment updates.")
      ),
      el("div", {},
        el("h3", {}, "Frequently Asked Questions"),
        el("div", { class: "faq-item" },
          el("h4", {}, "How are duplicate pickups prevented?"),
          el("p", {}, "Each bundle claim uses an atomic conditional update on the backend so only the first volunteer succeeds.")
        ),
        el("div", { class: "faq-item" },
          el("h4", {}, "Can I donate from a custom location?"),
          el("p", {}, "Yes. Donors can pick a nearby collection point or enter an Other Location with address and landmark.")
        ),
        el("div", { class: "faq-item" },
          el("h4", {}, "Do I choose which pickup to claim?"),
          el("p", {}, "Yes. The system recommends best matches by item, quantity, city, and urgency, and volunteers choose what to claim.")
        )
      )
    )
  );

  app.replaceChildren(hero, howItWorks, storytelling, joinSection, aboutSection);
  refreshIcons();
  loadLandingImpact();

  if (scrollTarget) {
    const target = document.getElementById(scrollTarget);
    if (target) setTimeout(() => target.scrollIntoView({ behavior: "smooth" }), 50);
  }
}
