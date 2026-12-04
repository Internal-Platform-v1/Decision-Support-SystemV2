/* ============================================================
   CURRENT USER NAME
   Greeting logic:
     1) `firstName` field from Firestore (primary)
     2) first token of `name` as fallback
     3) ""

   Reads from the live session first so a stale `window.currentUserProfile`
   or a stale `firstName` field can't poison the greeting.
   ============================================================ */

function firstNameForGreeting(source) {
  if (!source) return "";

  const fn = String(source.firstName || "").trim();
  if (fn) return fn;

  const full = String(source.name || source.displayName || source.fullName || "").trim();
  if (full) {
    const parts = full.split(/\s+/);
    return parts[0] || "";
  }
  return "";
}

function updateDashboardUserName(profile) {
  const nameElement = document.getElementById("currentUserName");
  if (!nameElement) return;

  let firstName = "";
  try {
    const raw = localStorage.getItem("bd_logged_in_user");
    if (raw) {
      const u = JSON.parse(raw);
      if (u) firstName = firstNameForGreeting(u);
    }
  } catch (_) {}

  if (!firstName) firstName = firstNameForGreeting(profile);
  if (!firstName) firstName = firstNameForGreeting(window.currentUserProfile);
  if (!firstName) return;

  nameElement.textContent = "";
  const spaceSpan = document.createElement("span");
  spaceSpan.style.color = "#10134f";
  spaceSpan.textContent = " ";
  nameElement.appendChild(spaceSpan);
  nameElement.appendChild(document.createTextNode(firstName));

  if (typeof window.bdToolsUserReady === "function") {
    window.bdToolsUserReady();
  }
}

document.addEventListener("currentUserProfileLoaded", function (event) {
  updateDashboardUserName(event.detail);
});

document.addEventListener("DOMContentLoaded", function () {
  updateDashboardUserName(window.currentUserProfile);
});


/* =========================================================
   BD TOOLS — MAIN DASHBOARD JS
   ========================================================= */

"use strict";

const Store = window.GuideStore;

const TOTAL_GUIDE_COUNT = 75;
const TOTAL_TOOLS_COUNT = 6;

const LS_USAGE   = "guideUsageCounts";
const LS_HISTORY = "guideHistory";
const LS_FAVS    = "guideFavorites";

// NEW — max rows rendered inside each dashboard panel.
// Stats and storage caps are handled in guide-store.js.
const PANEL_LIMIT = 10;


/* ---------------------------------------------------------
   Storage helpers (fallback only — used when Store is null)
   --------------------------------------------------------- */

function readJSONFallback(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : parsed;
  } catch (e) { return fallback; }
}

function writeJSONFallback(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}


/* ---------------------------------------------------------
   Per-guide icon
   --------------------------------------------------------- */

function guideIconFromUrl(url) {
  const u = String(url || "").toLowerCase();
  if (/debtor-update-per-bol/.test(u))         return "fa-file-invoice-dollar";
  if (/debtor-update-per-loa/.test(u))         return "fa-file-signature";
  if (/debtor-update-per-rvsl/.test(u))        return "fa-right-left";
  if (/weight-update-per-bol/.test(u))         return "fa-weight-scale";
  if (/service-level-type/.test(u))            return "fa-truck-fast";
  if (/reference-number/.test(u))              return "fa-dollar-sign";
  if (/fuel-guide/.test(u))                    return "fa-gas-pump";
  if (/surcharge-guide/.test(u))               return "fa-receipt";
  if (/eprt-guide/.test(u))                    return "fa-file-lines";
  if (/eprt-submission/.test(u))               return "fa-paper-plane";
  if (/checking-eprs/.test(u))                 return "fa-magnifying-glass";
  if (/base-rater/.test(u))                    return "fa-calculator";
  if (/discount-amc-guide/.test(u))            return "fa-tags";
  if (/courtesy-discount/.test(u))             return "fa-hand-holding-dollar";
  if (/high-cost-fee/.test(u))                 return "fa-dollar-sign";
  if (/peak-surcharge-fee/.test(u))            return "fa-arrow-trend-up";
  if (/california-compliance/.test(u))         return "fa-shield-halved";
  if (/zip-service-charge/.test(u))            return "fa-location-dot";
  if (/cross-border-processing-fee/.test(u))   return "fa-globe";
  if (/canadian-custom-inspection-fee/.test(u))return "fa-list-check";
  if (/canadian-surcharge-guide/.test(u))      return "fa-table-cells";
  if (/weighing-service-guide/.test(u))        return "fa-weight-scale";
  if (/nost-guide/.test(u))                    return "fa-clipboard";
  if (/sort-and-segregate-guide/.test(u))      return "fa-list";
  if (/notify-fee-guide/.test(u))              return "fa-bell";
  if (/lumper-fee-guide/.test(u))              return "fa-bag-shopping";
  if (/storage-fee-guide/.test(u))             return "fa-warehouse";
  if (/redelivery-handling-guide/.test(u))     return "fa-truck";
  if (/handling-notactive-guide/.test(u))      return "fa-user-xmark";
  if (/creating-customer-account/.test(u))     return "fa-user-plus";
  if (/account-creation-steps/.test(u))        return "fa-list-check";
  if (/searching-account-guide/.test(u))       return "fa-user-magnifying-glass";
  if (/updating-pt-scacbu-guide/.test(u))      return "fa-list-check";
  if (/region-and-ehot-queue/.test(u))         return "fa-globe";
  if (/tplo-guide/.test(u))                    return "fa-sitemap";
  if (/tphi-guide/.test(u))                    return "fa-diagram-project";
  if (/paud-tpkn-guide/.test(u))               return "fa-boxes-stacked";
  if (/crau-guide/.test(u))                    return "fa-clipboard-list";
  if (/paud-fpay-guide/.test(u))               return "fa-credit-card";
  if (/cod-guide/.test(u))                     return "fa-money-bill-transfer";
  if (/ispd-guide/.test(u))                    return "fa-user-xmark";
  if (/lmpb-guide/.test(u))                    return "fa-hand-holding-dollar";
  if (/irt1-po-number-division-guide/.test(u)) return "fa-hashtag";
  if (/irt-vsat-guide/.test(u))                return "fa-file-lines";
  if (/saf2-guide/.test(u))                    return "fa-scale-balanced";
  if (/bloa-guide/.test(u))                    return "fa-file-signature";
  if (/pat8-guide/.test(u))                    return "fa-building";
  if (/pat7-guide/.test(u))                    return "fa-clipboard-check";
  if (/pars-guide/.test(u))                    return "fa-user-check";
  if (/cort-guide/.test(u))                    return "fa-rotate";
  if (/hot-ehot-queue-guide/.test(u))          return "fa-fire";
  if (/ovc-general-guide/.test(u))             return "fa-shield-halved";
  if (/reweigh-general-guide/.test(u))         return "fa-weight-scale";
  if (/correction-code-guide/.test(u))         return "fa-wand-magic-sparkles";
  if (/fedex-direct-guide/.test(u))            return "fa-road";
  if (/class-update-guide/.test(u))            return "fa-layer-group";
  if (/rate-volume-guide/.test(u))             return "fa-chart-column";
  if (/shave-a-day-guide/.test(u))             return "fa-calendar-day";
  if (/information-validation-guide/.test(u))  return "fa-magnifying-glass-minus";
  if (/missing-docs-guide/.test(u))            return "fa-file-circle-exclamation";
  if (/keep-or-remove-payment-guide/.test(u))  return "fa-money-bill";
  if (/demand-invoice-guide/.test(u))          return "fa-file-invoice";
  if (/recycled-pro-guide/.test(u))            return "fa-recycle";
  if (/employee-discount-guide/.test(u))       return "fa-user-tag";
  if (/void-and-wo-guide/.test(u))             return "fa-file-circle-xmark";
  if (/pro-no-suffix/.test(u))                 return "fa-list-ol";
  if (/volume-application/.test(u))            return "fa-box-open";
  if (/priority-plus-guide/.test(u))           return "fa-gauge-high";
  if (/rerate-treatment-process-guide/.test(u))return "fa-rotate";
  if (/inbond-fee-guide/.test(u))              return "fa-hand-holding-dollar";
  if (/handling-fee-guide/.test(u))            return "fa-hand";
  if (/ispi-guide/.test(u))                    return "fa-arrows-rotate";
  if (/all-shorts-guide/.test(u))              return "fa-boxes-stacked";
  if (/sales-write-off-guide/.test(u))         return "fa-file-pen";
  if (/wo-process-caps-guide/.test(u))         return "fa-file-circle-xmark";
  return "fa-file-lines";
}


/* ---------------------------------------------------------
   Category tag + color
   --------------------------------------------------------- */

function categoryFromUrl(url) {
  const u = String(url || "");
  if (/Billing%20Dispute|Billing Dispute/i.test(u))   return { tag: "Billing Dispute",   color: "purple" };
  if (/Pricing/i.test(u))                             return { tag: "Pricing",           color: "orange" };
  if (/Surcharge/i.test(u))                           return { tag: "Surcharges",        color: "blue"   };
  if (/Account%20Handling|Account Handling/i.test(u)) return { tag: "Account Handling",  color: "green"  };
  if (/PAUD/i.test(u))                                return { tag: "PAUD Queue",        color: "indigo" };
  if (/Other%20Guides|Other Guides/i.test(u))         return { tag: "Other Operational", color: "pink"   };
  return { tag: "Guide", color: "purple" };
}

function relativeTime(ts) {
  const diff = Date.now() - Number(ts || 0);
  if (!isFinite(diff) || diff < 0) return "just now";
  const s = Math.floor(diff / 1000);
  if (s < 45) return "just now";
  if (s < 90) return "1 min ago";
  const m = Math.floor(s / 60);
  if (m < 60) return m + " mins ago";
  const h = Math.floor(m / 60);
  if (h < 24) return h + " hour" + (h === 1 ? "" : "s") + " ago";
  const d = Math.floor(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return d + " days ago";
  const w = Math.floor(d / 7);
  if (w < 5) return w + " week" + (w === 1 ? "" : "s") + " ago";
  return new Date(Number(ts)).toLocaleDateString();
}

function escapeAttr(value) {
  return String(value || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}


/* ---------------------------------------------------------
   Data reads (via GuideStore — synchronous, localStorage only)
   --------------------------------------------------------- */

function getMostUsedList(limit) {
  let items;
  if (Store) items = Store.getMostUsed();
  else {
    const usage = readJSONFallback(LS_USAGE, {});
    items = Object.keys(usage).map(function (url) {
      return { url: url, title: usage[url]?.title || "Untitled Guide", count: Number(usage[url]?.count) || 0 };
    }).sort(function (a, b) { return b.count - a.count; });
  }
  return limit ? items.slice(0, limit) : items;
}

function getRecentList(limit) {
  let items;
  if (Store) items = Store.getHistory();
  else {
    const h = readJSONFallback(LS_HISTORY, []);
    items = Array.isArray(h) ? h.slice().reverse() : [];
  }
  return limit ? items.slice(0, limit) : items;
}

function getFavoriteList(limit) {
  let items;
  if (Store) items = Store.getFavoriteList();
  else {
    const f = readJSONFallback(LS_FAVS, {});
    items = Object.keys(f).map(function (url) {
      return { url: url, title: f[url]?.title || "Untitled Guide", timestamp: Number(f[url]?.timestamp) || 0 };
    });
  }
  return limit ? items.slice(0, limit) : items;
}

function getFavoritesCount() { return getFavoriteList().length; }
function getUniqueHistoryCount() { return getRecentList().length; }


/* ---------------------------------------------------------
   Stat cards
   --------------------------------------------------------- */

function updateStats() {
  const guidesEl    = document.getElementById("statGuides");
  const toolsEl     = document.getElementById("statTools");
  const recentEl    = document.getElementById("statRecent");
  const favoritesEl = document.getElementById("statFavorites");

  if (guidesEl)    guidesEl.textContent    = TOTAL_GUIDE_COUNT;
  if (toolsEl)     toolsEl.textContent     = TOTAL_TOOLS_COUNT;
  if (recentEl)    recentEl.textContent    = getUniqueHistoryCount();
  if (favoritesEl) favoritesEl.textContent = getFavoritesCount();
}


/* ---------------------------------------------------------
   Toast
   --------------------------------------------------------- */

const toast = document.getElementById("toast");

function showToast(message, isError) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.toggle("error", !!isError);
  toast.classList.add("show");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 1800);
}


/* ---------------------------------------------------------
   Panels
   --------------------------------------------------------- */

const mostUsedList  = document.getElementById("mostUsedList");
const recentList    = document.getElementById("recentList");
const favoritesList = document.getElementById("favoritesList");

function renderLists() {

  if (mostUsedList) {
    const items = getMostUsedList(PANEL_LIMIT);              // CHANGED
    if (!items.length) {
      mostUsedList.innerHTML = '<div class="list-row"><span class="row-name">No usage yet — open a guide to start tracking.</span></div>';
    } else {
      mostUsedList.innerHTML = items.map(function (g) {
        const cat  = categoryFromUrl(g.url);
        const icon = guideIconFromUrl(g.url);
        return (
          '<div class="list-row clickable" data-name="' + escapeAttr(g.title) + '" data-url="' + escapeAttr(g.url) + '">' +
            '<span class="rank ' + cat.color + '" aria-hidden="true"><i class="fa-solid ' + icon + '"></i></span>' +
            '<span class="row-name">' + escapeAttr(g.title) + '</span>' +
            '<span class="tag ' + (cat.color === "orange" ? "orange" : "") + '">' + escapeAttr(cat.tag) + '</span>' +
            '<button class="star" type="button" aria-label="Favorite" data-fav-url="' + escapeAttr(g.url) + '">☆</button>' +
          '</div>'
        );
      }).join("");
    }
  }

  if (recentList) {
    const items = getRecentList(PANEL_LIMIT);                // CHANGED
    if (!items.length) {
      recentList.innerHTML = '<div class="list-row"><span class="row-name">Nothing here yet — your recently opened guides will appear here.</span></div>';
    } else {
      recentList.innerHTML = items.map(function (r) {
        const cat  = categoryFromUrl(r.url);
        const icon = guideIconFromUrl(r.url);
        return (
          '<div class="list-row clickable" data-name="' + escapeAttr(r.title) + '" data-url="' + escapeAttr(r.url) + '">' +
            '<span class="recent-icon ' + cat.color + '" aria-hidden="true"><i class="fa-solid ' + icon + '"></i></span>' +
            '<span class="row-name">' + escapeAttr(r.title) + '</span>' +
            '<span class="recent-time">' + escapeAttr(relativeTime(r.timestamp)) + '</span>' +
            '<span class="row-chevron">›</span>' +
          '</div>'
        );
      }).join("");
    }
  }

  if (favoritesList) {
    const items = getFavoriteList(PANEL_LIMIT);              // CHANGED
    if (!items.length) {
      favoritesList.innerHTML = '<div class="list-row"><span class="row-name">No favorites yet — click the ☆ on any guide to save it.</span></div>';
    } else {
      favoritesList.innerHTML = items.map(function (g) {
        const cat  = categoryFromUrl(g.url);
        const icon = guideIconFromUrl(g.url);
        return (
          '<div class="list-row clickable" data-name="' + escapeAttr(g.title) + '" data-url="' + escapeAttr(g.url) + '">' +
            '<span class="recent-icon ' + cat.color + '" aria-hidden="true"><i class="fa-solid ' + icon + '"></i></span>' +
            '<span class="row-name">' + escapeAttr(g.title) + '</span>' +
            '<span class="tag ' + (cat.color === "orange" ? "orange" : "") + '">' + escapeAttr(cat.tag) + '</span>' +
            '<button class="star active" type="button" aria-label="Remove favorite" data-fav-url="' + escapeAttr(g.url) + '">★</button>' +
          '</div>'
        );
      }).join("");
    }
  }

  updateStats();
}

renderLists();

window.addEventListener("guidestore:ready", renderLists);


/* ---------------------------------------------------------
   Track + open — waits for Firestore write before navigating
   --------------------------------------------------------- */

async function trackAndOpen(url, title) {
  if (!url) return;

  if (Store && typeof Store.trackOpen === "function") {
    try {
      await Promise.race([
        Promise.resolve(Store.trackOpen(title, url)),
        new Promise(function (r) { setTimeout(r, 500); })  // cap wait
      ]);
    } catch (_) {}
  }

  window.location.href = url;
}

function toggleFavorite(url, title) {
  if (!url) return;
  if (Store && typeof Store.toggleFavorite === "function") {
    let added = false;
    try { added = Store.toggleFavorite(title, url); } catch (_) {}
    showToast(added ? "Added to Favorites" : "Removed from Favorites");
    renderLists();
    return;
  }
  const favs = readJSONFallback(LS_FAVS, {});
  let added;
  if (favs[url]) { delete favs[url]; added = false; }
  else { favs[url] = { title: title || "Untitled Guide", url: url, timestamp: Date.now() }; added = true; }
  writeJSONFallback(LS_FAVS, favs);
  showToast(added ? "Added to Favorites" : "Removed from Favorites");
  renderLists();
}


/* ---------------------------------------------------------
   Quick Access + View All
   --------------------------------------------------------- */

function openGuide(name) {
  const guideRoutes = {
    "Billing Dispute Guides": "guides/Billing%20Dispute%20Guides/billing-dispute-guides.html",
    "Pricing General Guides": "guides/Pricing%20Guides/pricing-guides.html",
    "Surcharges Guide":       "guides/Other%20Surcharge%20Guides/surcharge-guides.html",
    "Account Handling Guide": "guides/Account%20Handling%20Guides/account-handling-guides.html",
    "PAUD Queue's Guide":     "guides/PAUD%20Guides/paud-guides.html",
    "Other Operational Guides": "guides/Other%20Guides/other-guides.html"
  };
  const target = guideRoutes[name];
  if (target) { window.location.href = target; return; }
  showToast("Opening " + name);
}

function openGuideLibrary() { window.location.href = "all-guides.html"; }
window.openGuideLibrary = openGuideLibrary;

document.querySelectorAll(".quick-card").forEach(function (card) {
  function activate() { openGuide(card.dataset.guide); }
  card.addEventListener("click", function (event) {
    if (event.target.closest(".arrow-btn")) event.stopPropagation();
    activate();
  });
  card.addEventListener("keydown", function (event) {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); }
  });
  const arrow = card.querySelector(".arrow-btn");
  if (arrow) arrow.addEventListener("click", function (event) { event.stopPropagation(); activate(); });
});

const VIEW_ALL_ROUTES = {
  "view-all":       "all-guides.html",
  "view-most":      "most-used-guides.html",
  "view-recent":    "recent-activity.html",
  "view-favorites": "favorites.html"
};

document.querySelectorAll("[data-action]").forEach(function (button) {
  button.addEventListener("click", function () {
    const target = VIEW_ALL_ROUTES[button.dataset.action];
    if (target) window.location.href = target;
  });
});

document.addEventListener("bdtools:explore-guides", function () { openGuideLibrary(); });


/* ---------------------------------------------------------
   Delegated click — stars + rows only
   --------------------------------------------------------- */

document.addEventListener("click", function (event) {

  const fav = event.target.closest(".star");
  if (fav) {
    event.preventDefault();
    event.stopPropagation();
    const row   = fav.closest("[data-url]");
    const url   = fav.dataset.favUrl || row?.dataset.url;
    const title = row?.dataset.name;
    toggleFavorite(url, title);
    return;
  }

  const row = event.target.closest(".list-row.clickable");
  if (row) {
    event.preventDefault();
    trackAndOpen(row.dataset.url, row.dataset.name);
  }
});


/* ---------------------------------------------------------
   Search + header events
   --------------------------------------------------------- */

function performSearch(value) {
  const q = String(value || "").trim().toLowerCase();
  if (!q) { showToast("Type a guide, tool, or topic to search"); return; }
  const pool = new Set();
  getMostUsedList().forEach(function (g) { pool.add(g.title); });
  getRecentList().forEach(function (g) { pool.add(g.title); });
  ["Billing Dispute","Pricing General","Surcharges","Account Handling","PAUD Queue","Other Operational","All Guides"]
    .forEach(function (l) { pool.add(l); });
  const matches = Array.from(pool).filter(function (i) { return i.toLowerCase().includes(q); });
  showToast(matches.length
    ? matches.length + " result" + (matches.length > 1 ? "s" : "") + " found"
    : "No matching guide found");
}
window.performSearch = performSearch;

const heroSearchBtn = document.getElementById("heroSearchBtn");
const heroSearch    = document.getElementById("heroSearch");
if (heroSearchBtn && heroSearch) {
  heroSearchBtn.addEventListener("click", function () { performSearch(heroSearch.value); });
  heroSearch.addEventListener("keydown", function (event) {
    if (event.key === "Enter") performSearch(event.target.value);
  });
}

document.addEventListener("bdtools:profile-action", function (event) {
  const detail = event.detail || {};
  const action = detail.action || "profile";
  showToast(action.charAt(0).toUpperCase() + action.slice(1) + " selected");
});
document.addEventListener("bdtools:notifications", function () { showToast("Notifications opened"); });
document.addEventListener("bdtools:case-directory", function (event) {
  const detail = event.detail || {};
  showToast((detail.label || "Case Directory") + " selected");
});
document.addEventListener("bdtools:search", function (event) {
  performSearch(event.detail ? event.detail.value : "");
});


window.addEventListener("pageshow", function () {
  if (document.getElementById("mostUsedList") ||
      document.getElementById("recentList") ||
      document.getElementById("favoritesList")) {
    renderLists();
  }
});

window.addEventListener("storage", function (event) {
  if (event.key === LS_USAGE || event.key === LS_HISTORY || event.key === LS_FAVS) {
    renderLists();
  }
});

/* ============================================================
   FxF UPDATES WIDGET
   Image trigger → hover wipes a translucent card out to the right.
   The card shows ONE announcement at a time and auto-rotates:
   the incoming title slides down from the top, the outgoing one
   drops down and out. Dots + "View All Updates" are always shown.
   Shares the same data source + unread key as the header bell.
   ============================================================ */
(function () {
    const widget = document.getElementById("fxfUpdatesWidget");
    if (!widget) return;

    const btn     = document.getElementById("fxfUpdatesBtn");
    const panel   = document.getElementById("fxfUpdatesPanel");
    const ticker  = document.getElementById("fxfUpdatesTicker");
    const dotsEl  = document.getElementById("fxfUpdatesDots");
    const badgeEl = document.getElementById("fxfUpdatesBadge");
    const viewAll = document.getElementById("fxfViewAllBtn");

    const UPDATES_URL = "fxf-updates.html";
    const VIEWED_KEY  = "bd_viewed_announcements_v1";
    const COLLECTION  = "announcements";

    const ROTATE_MS = 3800;   // how long each announcement stays on screen
    const SLIDE_MS  = 560;    // must match the CSS transition duration

    const CATEGORY_META = {
        general:   { icon: "fa-bullhorn",             cls: "category-general"   },
        whats_new: { icon: "fa-wand-magic-sparkles",  cls: "category-whats_new" },
        reminders: { icon: "fa-triangle-exclamation", cls: "category-reminders" },
        issues:    { icon: "fa-bug",                  cls: "category-issues"    },
        guides:    { icon: "fa-book-open",            cls: "category-guides"    }
    };

    let lastItems    = [];
    let currentIndex = 0;
    let rotateTimer  = null;
    let closeTimer   = null;

    /* ---------- helpers ---------- */
    function esc(v) {
        return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }
    function getSeen() {
        try {
            const raw = localStorage.getItem(VIEWED_KEY);
            const obj = raw ? JSON.parse(raw) : null;
            return obj && typeof obj === "object" ? obj : {};
        } catch (_) { return {}; }
    }
    function setSeen(m) { try { localStorage.setItem(VIEWED_KEY, JSON.stringify(m)); } catch (_) {} }

    function isPublished(d) {
        if (!d) return false;
        const p = d.published;
        return p === true || p === "true" || p === 1;
    }
    function stamp(doc) {
        const d = doc.data() || {};
        const u = d.updatedAt;
        let s = "";
        if (u) {
            if (typeof u.toMillis === "function") s = String(u.toMillis());
            else if (typeof u.seconds === "number") s = String(u.seconds * 1000 + Math.floor((u.nanoseconds || 0) / 1e6));
            else s = String(u);
        }
        if (!s) s = String(d.date || "");
        if (!s) s = (d.title || "") + "|" + (d.message || "");
        return s;
    }
    function rawTime(d) {
        const u = d.updatedAt;
        if (u && typeof u.toMillis === "function") return u.toMillis();
        if (u && typeof u.seconds === "number")   return u.seconds * 1000;
        const t = Date.parse(d.date || "");
        return isFinite(t) ? t : 0;
    }
    function timeAgo(ms) {
        if (!ms) return "Just now";
        const diff = Date.now() - ms;
        const m = Math.floor(diff / 60000);
        if (m < 1)  return "Just now";
        if (m < 60) return m + "m ago";
        const h = Math.floor(m / 60);
        if (h < 24) return h + "h ago";
        const d = Math.floor(h / 24);
        if (d < 7)  return d + "d ago";
        return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }

    function buildFromSnapshot(snap) {
        const seen = getSeen();
        const items = [];
        snap.forEach(function (doc) {
            const d = doc.data() || {};
            if (!isPublished(d)) return;
            const key = doc.id + "::" + stamp(doc);
            items.push({
                id:       doc.id,
                key:      key,
                unread:   !seen[key],
                title:    d.title    || "Untitled Update",
                message:  d.message  || "",
                category: d.category || "general",
                rawTime:  rawTime(d)
            });
        });
        items.sort(function (a, b) { return b.rawTime - a.rawTime; });
        return items;
    }

    /* ---------- badge ---------- */
    function updateBadge() {
        if (!lastItems.length) {
            badgeEl.hidden = true;
            widget.classList.remove("has-updates");
            return;
        }
        let unread = 0;
        lastItems.forEach(function (i) { if (i.unread) unread++; });

        if (unread > 0) {
            badgeEl.textContent = unread > 9 ? "9+" : String(unread);
            badgeEl.hidden = false;
            widget.classList.add("has-updates");
        } else {
            badgeEl.hidden = true;
            widget.classList.remove("has-updates");
        }
    }

    /* ---------- ticker ---------- */
    function renderTicker() {
        if (!lastItems.length) {
            ticker.innerHTML = '<div class="fxf-updates-empty">No updates available right now.</div>';
            dotsEl.innerHTML = "";
            updateBadge();
            return;
        }
        if (currentIndex >= lastItems.length) currentIndex = 0;

        ticker.innerHTML = lastItems.map(function (item, i) {
            const meta = CATEGORY_META[item.category] || CATEGORY_META.general;
            return (
                '<button type="button" class="fxf-update-slide' +
                        (i === currentIndex ? ' is-active' : '') +
                        '" data-idx="' + i + '" data-fxf-id="' + esc(item.id) + '">' +
                    '<span class="fxf-update-slide-icon ' + meta.cls + '" aria-hidden="true">' +
                        '<i class="fa-solid ' + meta.icon + '"></i>' +
                    '</span>' +
                    '<span class="fxf-update-slide-body">' +
                        '<span class="fxf-update-slide-title">' + esc(item.title) + '</span>' +
                        '<span class="fxf-update-slide-time">' + esc(timeAgo(item.rawTime)) + '</span>' +
                    '</span>' +
                    '<span class="fxf-update-slide-chevron" aria-hidden="true">›</span>' +
                '</button>'
            );
        }).join("");

        renderDots();
        updateBadge();
    }

    function renderDots() {
        if (lastItems.length < 2) { dotsEl.innerHTML = ""; return; }
        dotsEl.innerHTML = lastItems.map(function (_, i) {
            return '<button type="button" class="fxf-dot' +
                    (i === currentIndex ? ' is-active' : '') +
                    '" data-dot="' + i + '" aria-label="Announcement ' + (i + 1) + '"></button>';
        }).join("");
    }

    function syncDots() {
        dotsEl.querySelectorAll(".fxf-dot").forEach(function (dot, i) {
            dot.classList.toggle("is-active", i === currentIndex);
        });
    }

    /* slide down → out, slide in → from the top */
    function goToIndex(next) {
        if (!lastItems.length) return;
        const total = lastItems.length;
        next = ((next % total) + total) % total;
        if (next === currentIndex) return;

        const slides = ticker.querySelectorAll(".fxf-update-slide");
        const prev     = slides[currentIndex];
        const incoming = slides[next];

        if (prev) {
            prev.classList.remove("is-active");
            prev.classList.add("is-leaving");
            window.setTimeout(function () {
                // park it back above the viewport without animating
                prev.style.transition = "none";
                prev.classList.remove("is-leaving");
                void prev.offsetHeight;
                prev.style.transition = "";
            }, SLIDE_MS);
        }
        if (incoming) incoming.classList.add("is-active");

        currentIndex = next;
        syncDots();
    }

    /* ---------- auto-rotation ---------- */
    function startRotation() {
        stopRotation();
        if (lastItems.length < 2) return;
        rotateTimer = window.setInterval(function () {
            goToIndex(currentIndex + 1);
        }, ROTATE_MS);
    }
    function stopRotation() {
        if (rotateTimer) { clearInterval(rotateTimer); rotateTimer = null; }
    }

    /* ---------- marking seen ---------- */
    function markAllSeen() {
        if (!lastItems.length) return;
        const seen = getSeen();
        const now = Date.now();
        lastItems.forEach(function (i) { seen[i.key] = now; i.unread = false; });
        setSeen(seen);
        updateBadge();
    }

    function goToUpdates() {
        markAllSeen();
        window.location.href = UPDATES_URL;
    }

    /* ---------- open / close ---------- */
    function openPanel() {
        clearTimeout(closeTimer);
        const seen = getSeen();
        lastItems.forEach(function (i) { i.unread = !seen[i.key]; });
        updateBadge();
        widget.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
        startRotation();
    }
    function closePanel() {
        widget.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
        stopRotation();
    }
    function scheduleClose() {
        clearTimeout(closeTimer);
        closeTimer = window.setTimeout(closePanel, 180);
    }
    function cancelClose() { clearTimeout(closeTimer); }

    /* ---------- firestore ---------- */
    function subscribe(db) {
        db.collection(COLLECTION).onSnapshot(function (snap) {
            lastItems = buildFromSnapshot(snap);
            renderTicker();
            if (widget.classList.contains("open")) startRotation();
        }, function (err) {
            console.warn("[fxf-updates] snapshot failed:", err && (err.code || err.message));
            ticker.innerHTML = '<div class="fxf-updates-empty">Could not load updates right now.</div>';
            dotsEl.innerHTML = "";
            badgeEl.hidden = true;
            widget.classList.remove("has-updates");
        });
    }
    function waitForDb() {
        if (window.firebase && firebase.apps && firebase.apps.length) {
            try { subscribe(window.db || firebase.firestore()); }
            catch (e) { console.warn("[fxf-updates] firestore init failed:", e); }
            return;
        }
        setTimeout(waitForDb, 250);
    }

    /* ---------- events ---------- */
    // icon hover → open, leaving the icon schedules a close
    btn.addEventListener("mouseenter", openPanel);
    btn.addEventListener("mouseleave", scheduleClose);

    // moving into the card keeps it open, and pauses the rotation so
    // the reader can finish the announcement they're on
    panel.addEventListener("mouseenter", function () { cancelClose(); stopRotation(); });
    panel.addEventListener("mouseleave", function () { scheduleClose(); startRotation(); });

    // keyboard
    btn.addEventListener("focus", openPanel);
    widget.addEventListener("focusout", function (e) {
        if (!widget.contains(e.relatedTarget)) scheduleClose();
    });

    // click the icon → straight to the updates page
    btn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        goToUpdates();
    });

    // click an announcement → updates page
    ticker.addEventListener("click", function (e) {
        const slide = e.target.closest(".fxf-update-slide");
        if (!slide) return;
        e.preventDefault();
        e.stopPropagation();
        goToUpdates();
    });

    // dots → jump to that announcement, restart the timer
    dotsEl.addEventListener("click", function (e) {
        const dot = e.target.closest(".fxf-dot");
        if (!dot) return;
        e.preventDefault();
        e.stopPropagation();
        goToIndex(Number(dot.dataset.dot));
        startRotation();
    });

    // view all
    viewAll.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        goToUpdates();
    });

    // click outside / Escape closes
    document.addEventListener("click", function (e) {
        if (!widget.contains(e.target)) closePanel();
    });
    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && widget.classList.contains("open")) closePanel();
    });

    // cross-tab sync with the header bell
    window.addEventListener("storage", function (e) {
        if (e.key === VIEWED_KEY && lastItems.length) {
            const seen = getSeen();
            lastItems.forEach(function (i) { i.unread = !seen[i.key]; });
            updateBadge();
        }
    });

    waitForDb();
})();
