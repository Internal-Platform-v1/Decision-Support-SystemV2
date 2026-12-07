/* ============================================================
   FxF UPDATES PAGE
   - Reads the "announcements" Firestore collection (published only)
   - Marks unread state through the shared
     `bd_viewed_announcements_v1` localStorage key, so the header
     bell + banner stay in sync
   - Search + category filter + Mark all as read
   - Expand to Full Page + Native Fullscreen controls
   - Renders each announcement's optional Button Link as a CTA
   ============================================================ */
(function () {
  'use strict';

  /* ============================================================
     PART 1 — ANNOUNCEMENTS LIST
     ============================================================ */
  (function initAnnouncementsList() {
    const VIEWED_KEY = 'bd_viewed_announcements_v1';
    const COLLECTION = 'announcements';

    const CATEGORY_META = {
      general:   { icon: 'fa-bullhorn',             label: 'General',    cls: 'category-general'   },
      whats_new: { icon: 'fa-wand-magic-sparkles',  label: "What's New", cls: 'category-whats_new' },
      reminders: { icon: 'fa-triangle-exclamation', label: 'Reminders',  cls: 'category-reminders' },
      issues:    { icon: 'fa-bug',                  label: 'Issues',     cls: 'category-issues'    },
      guides:    { icon: 'fa-book-open',            label: 'Guides',     cls: 'category-guides'    }
    };

    let allItems      = [];
    let currentFilter = 'all';
    let searchQuery   = '';

    /* ---------- helpers ---------- */
    function esc(v) {
      return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function getSeen() {
      try {
        const raw = localStorage.getItem(VIEWED_KEY);
        const obj = raw ? JSON.parse(raw) : null;
        return obj && typeof obj === 'object' ? obj : {};
      } catch (_) { return {}; }
    }
    function setSeen(m) {
      try { localStorage.setItem(VIEWED_KEY, JSON.stringify(m)); } catch (_) {}
    }
    function isPublished(d) {
      if (!d) return false;
      const p = d.published;
      return p === true || p === 'true' || p === 1;
    }
    function stamp(doc) {
      const d = doc.data() || {};
      const u = d.updatedAt;
      let s = '';
      if (u) {
        if (typeof u.toMillis === 'function') s = String(u.toMillis());
        else if (typeof u.seconds === 'number') s = String(u.seconds * 1000 + Math.floor((u.nanoseconds || 0) / 1e6));
        else s = String(u);
      }
      if (!s) s = String(d.date || '');
      if (!s) s = (d.title || '') + '|' + (d.message || '');
      return s;
    }
    function rawTime(d) {
      const u = d.updatedAt;
      if (u && typeof u.toMillis === 'function') return u.toMillis();
      if (u && typeof u.seconds === 'number')   return u.seconds * 1000;
      const t = Date.parse(d.date || '');
      return isFinite(t) ? t : 0;
    }
    function formatTime(ms) {
      if (!ms) return '';
      const diff = Date.now() - ms;
      const m = Math.floor(diff / 60000);
      if (m < 1) return 'Just now';
      if (m < 60) return m + 'm ago';
      const h = Math.floor(m / 60);
      if (h < 24) return h + 'h ago';
      const d = Math.floor(h / 24);
      if (d === 1) return 'Yesterday';
      if (d < 7) return d + 'd ago';
      const date = new Date(ms);
      const sameYear = date.getFullYear() === new Date().getFullYear();
      return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: sameYear ? undefined : 'numeric'
      });
    }
    function setText(id, val) {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    }

    /* ---------- snapshot -> items ---------- */
    function buildFromSnapshot(snap) {
      const seen = getSeen();
      const items = [];
      snap.forEach(function (doc) {
        const d = doc.data() || {};
        if (!isPublished(d)) return;
        const key = doc.id + '::' + stamp(doc);
        items.push({
          id:         doc.id,
          key:        key,
          unread:     !seen[key],
          title:      d.title      || 'Untitled Update',
          message:    d.message    || '',
          category:   d.category   || 'general',
          button:     d.button     || '',
          buttonLink: d.buttonLink || '',
          rawTime:    rawTime(d)
        });
      });
      items.sort(function (a, b) { return b.rawTime - a.rawTime; });
      return items;
    }

    /* ---------- stats ---------- */
    function updateStats() {
      const total  = allItems.length;
      const unread = allItems.filter(function (i) { return i.unread; }).length;
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const week   = allItems.filter(function (i) { return i.rawTime >= weekAgo; }).length;

      setText('count-total', total);
      setText('count-unread', unread);
      setText('count-week', week);

      const btn = document.getElementById('markAllRead');
      if (btn) btn.disabled = unread === 0;
    }

    /* ---------- render ---------- */
    function renderList() {
      const container = document.getElementById('announcementsList');
      if (!container) return;

      let filtered = allItems;

      if (currentFilter !== 'all') {
        filtered = filtered.filter(function (item) { return item.category === currentFilter; });
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        filtered = filtered.filter(function (item) {
          const catLabel = (CATEGORY_META[item.category] || CATEGORY_META.general).label;
          return (item.title + ' ' + item.message + ' ' + catLabel)
            .toLowerCase().indexOf(q) !== -1;
        });
      }

      const resultsText = document.getElementById('resultsText');
      if (resultsText) {
        const total = filtered.length;
        resultsText.textContent = 'Showing ' + total + ' update' + (total === 1 ? '' : 's');
      }

      if (!filtered.length) {
        container.innerHTML = '';
        const noResults = document.getElementById('noResults');
        const noResultsCopy = document.getElementById('noResultsCopy');
        if (noResults) noResults.hidden = false;
        if (noResultsCopy) {
          noResultsCopy.textContent = allItems.length
            ? 'Try a different search or category filter.'
            : 'Check back later for new announcements.';
        }
        updateStats();
        return;
      }

      const noResults = document.getElementById('noResults');
      if (noResults) noResults.hidden = true;

      container.innerHTML = filtered.map(function (item) {
        const meta = CATEGORY_META[item.category] || CATEGORY_META.general;

        // Render CTA link only if a buttonLink exists
        let ctaHtml = '';
        if (item.buttonLink) {
          const ctaLabel = item.button || 'Learn more';
          ctaHtml =
            '<a class="fxf-update-card-cta" href="' + esc(item.buttonLink) + '" ' +
                'target="_blank" rel="noopener noreferrer">' +
              '<span>' + esc(ctaLabel) + '</span>' +
              '<i class="fa-solid fa-arrow-right" aria-hidden="true"></i>' +
            '</a>';
        }

        return (
          '<article class="fxf-update-card' + (item.unread ? ' unread' : '') + '">' +
            '<div class="fxf-update-card-icon ' + meta.cls + '" aria-hidden="true">' +
              '<i class="fa-solid ' + meta.icon + '"></i>' +
            '</div>' +
            '<div class="fxf-update-card-body">' +
              '<div class="fxf-update-card-header">' +
                '<h3 class="fxf-update-card-title">' + esc(item.title) + '</h3>' +
                (item.unread ? '<span class="fxf-update-card-badge">New</span>' : '') +
              '</div>' +
              (item.message
                ? '<p class="fxf-update-card-message">' + esc(item.message) + '</p>'
                : '') +
              '<div class="fxf-update-card-meta">' +
                '<span class="fxf-update-card-category ' + meta.cls + '">' + esc(meta.label) + '</span>' +
                '<span class="fxf-update-card-time">' + esc(formatTime(item.rawTime)) + '</span>' +
              '</div>' +
              ctaHtml +
            '</div>' +
          '</article>'
        );
      }).join('');

      updateStats();
    }

    /* ---------- mark all read ---------- */
    function markAllAsRead() {
      if (!allItems.length) return;
      const seen = getSeen();
      const now = Date.now();
      allItems.forEach(function (item) {
        seen[item.key] = now;
        item.unread = false;
      });
      setSeen(seen);

      try {
        window.dispatchEvent(new StorageEvent('storage', {
          key: VIEWED_KEY,
          newValue: JSON.stringify(seen)
        }));
      } catch (_) {}

      renderList();
    }

    /* ---------- firestore ---------- */
    function subscribe(db) {
      db.collection(COLLECTION).onSnapshot(function (snap) {
        allItems = buildFromSnapshot(snap);
        renderList();
      }, function (err) {
        console.warn('[fxf-updates] snapshot failed:', err && (err.code || err.message));
        const rt = document.getElementById('resultsText');
        if (rt) rt.textContent = 'Could not load announcements right now.';
        const nr = document.getElementById('noResults');
        if (nr) nr.hidden = false;
        const nrc = document.getElementById('noResultsCopy');
        if (nrc) nrc.textContent = 'Please try again later.';
      });
    }
    function waitForDb() {
      if (window.firebase && firebase.apps && firebase.apps.length) {
        try { subscribe(window.db || firebase.firestore()); }
        catch (e) { console.warn('[fxf-updates] firestore init failed:', e); }
        return;
      }
      setTimeout(waitForDb, 250);
    }

    /* ---------- events ---------- */
    const searchInput = document.getElementById('guideSearch');
    const searchBtn   = document.getElementById('searchButton');
    const markAllBtn  = document.getElementById('markAllRead');
    const filterRow   = document.getElementById('filterRow');

    if (searchBtn && searchInput) {
      searchBtn.addEventListener('click', function () {
        searchQuery = String(searchInput.value || '').trim();
        renderList();
      });
      searchInput.addEventListener('input', function () {
        searchQuery = String(searchInput.value || '').trim();
        renderList();
      });
    }

    if (markAllBtn) markAllBtn.addEventListener('click', markAllAsRead);

    if (filterRow) {
      filterRow.addEventListener('click', function (e) {
        const chip = e.target.closest('.fxf-filter-chip');
        if (!chip) return;
        currentFilter = chip.dataset.filter || 'all';
        filterRow.querySelectorAll('.fxf-filter-chip').forEach(function (c) {
          c.classList.toggle('active', c === chip);
        });
        renderList();
      });
    }

    window.addEventListener('storage', function (e) {
      if (e.key === VIEWED_KEY && allItems.length) {
        const seen = getSeen();
        allItems.forEach(function (i) { i.unread = !seen[i.key]; });
        renderList();
      }
    });

    waitForDb();
  })();


  /* ============================================================
     PART 2 — EXPAND TO FULL PAGE + NATIVE FULLSCREEN
     ============================================================ */
  (function setupExpansion() {
    const fsBtn  = document.getElementById('fullscreenBtn');
    const expBtn = document.getElementById('expandPageBtn');
    const target = document.getElementById('announcementsSection');
    if (!target) return;

    const fsIcon  = fsBtn  ? fsBtn.querySelector('i')  : null;
    const expIcon = expBtn ? expBtn.querySelector('i') : null;

    function setFullscreenIcon(on) {
      if (!fsBtn || !fsIcon) return;
      fsIcon.className = on ? 'fa-solid fa-compress' : 'fa-solid fa-expand';
      fsBtn.title = on ? 'Exit Full Screen' : 'Enter Full Screen';
      fsBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Enter full screen');
      fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    function setExpandIcon(on) {
      if (!expBtn || !expIcon) return;
      expIcon.className = on ? 'fa-solid fa-minimize' : 'fa-solid fa-maximize';
      expBtn.title = on ? 'Exit Full Page' : 'Expand to Full Page';
      expBtn.setAttribute('aria-label', on ? 'Exit full page view' : 'Expand announcements to full page');
      expBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    function setExpandMode(on) {
      document.documentElement.classList.toggle('fxf-expanded', on);
      setExpandIcon(on);
      if (on && document.fullscreenElement) {
        document.exitFullscreen().catch(function () {});
      }
    }

    if (expBtn) {
      expBtn.addEventListener('click', function () {
        setExpandMode(!document.documentElement.classList.contains('fxf-expanded'));
      });
    }

    if (fsBtn) {
      fsBtn.addEventListener('click', async function () {
        try {
          if (!document.fullscreenElement) {
            if (document.documentElement.classList.contains('fxf-expanded')) {
              setExpandMode(false);
            }
            await target.requestFullscreen();
          } else {
            await document.exitFullscreen();
          }
        } catch (err) {
          console.warn('[fullscreen] unavailable — using Full Page instead', err);
          setExpandMode(true);
        }
      });
    }

    document.addEventListener('fullscreenchange', function () {
      setFullscreenIcon(!!document.fullscreenElement);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' &&
          !document.fullscreenElement &&
          document.documentElement.classList.contains('fxf-expanded')) {
        setExpandMode(false);
      }
    });

    setFullscreenIcon(!!document.fullscreenElement);
    setExpandIcon(document.documentElement.classList.contains('fxf-expanded'));
  })();

})();
