/* ============================================================
   shared/header/header.js
   ============================================================ */
(function () {
    "use strict";

    const THEME_KEY = "bd_theme";
    const ADMIN_URL = "admin-console/admin-dashboard/admin-dashboard.html";

    const ANNOUNCEMENTS_COLLECTION = "announcements";
    const HELP_COLLECTION = "help_requests";

    const VIEWED_KEY = "bd_viewed_announcements_v1";
    const HELP_IDS_KEY = "dss_help_ids_v2";
    const HELP_SEEN_KEY = "dss_help_seen_v2";

    const LOGGED_USER_KEY  = "bd_logged_in_user";
    const DISPLAY_NAME_KEY = "bd_display_name";

    // Cross-tab sign-out channel (only used to sync admin state now;
    // Firebase Auth handles user session sync natively)
    const SIGNOUT_BROADCAST_KEY = "bd_signout_broadcast";
    const AUTH_CHANNEL_NAME     = "bdtools:auth";

    const USER_LOOKUP_COLLECTIONS = [
        { name: "approved_users", fields: ["uid", "email"] }
    ];

    const ADMIN_ROLES = ["admin", "manager", "administrator"];

    /* Direct nav destinations (non-dropdown buttons) */
const NAV_DEST = {
    home:  "index.html",
    links: "links.html"
};

    /* Pages that should light up a dropdown toggle button */
const DROPDOWN_PAGES = {
    "legacy-case-directory.html": "directoryBtn",
    "shine-case-directory.html":  "directoryBtn",
    "employee-directory.html":    "directoryBtn",
    "ebs-response-template.html": "toolsBtn",
    "fbc-comments-guide.html":    "toolsBtn",
    "about-dss.html":             "aboutBtn",
    "fxf-updates.html":           "aboutBtn"
};

    const SLIDES = [
        { key: "general",   icon: "fa-solid fa-bullhorn",              label: "📢 Announcements" },
        { key: "whats_new", icon: "fa-solid fa-wand-magic-sparkles",   label: "✨ What's New?" },
        { key: "reminders", icon: "fa-solid fa-triangle-exclamation",  label: "⚠ Important Reminders" },
        { key: "issues",    icon: "fa-solid fa-bug",                   label: "🐞 Known Issues" },
        { key: "guides",    icon: "fa-solid fa-book-open",             label: "📚 New Guides Added" }
    ];

    let announcementsUnsubscribe = null;
    let helpUnsubscribe = null;
    let currentNotifications = [];

    function esc(v) {
        return String(v ?? "").replace(/[&<>"']/g, ch => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        }[ch]));
    }

    function firestore() {
        if (window.firebase && firebase.apps && firebase.apps.length) {
            return window.db || firebase.firestore();
        }
        return null;
    }

    function timeAgo(date) {
        if (!date) return "";
        const diff = Date.now() - date.getTime();
        const min = Math.floor(diff / 60000);
        if (min < 1) return "Just now";
        if (min < 60) return `${min}m ago`;
        const h = Math.floor(min / 60);
        if (h < 24) return `${h}h ago`;
        return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }

    /* ------------------------------------------------------------
       1. User Session Helpers
       ------------------------------------------------------------ */
    function getStoredUser() {
        try { return JSON.parse(localStorage.getItem(LOGGED_USER_KEY)) || null; }
        catch (e) { return null; }
    }

    function persistUser(user) {
        try { localStorage.setItem(LOGGED_USER_KEY, JSON.stringify(user)); } catch (e) {}
    }

    function clearStoredUser() {
        try {
            localStorage.removeItem(LOGGED_USER_KEY);
            localStorage.removeItem(DISPLAY_NAME_KEY);
        } catch (e) {}
    }

    function getUserRoleFromSession() {
        const user = getStoredUser();
        if (!user) return "user";
        const role = String(user.role || "").trim().toLowerCase();
        if (ADMIN_ROLES.includes(role)) return "admin";
        return "user";
    }

    function setAdminSession(user) {
        try {
            window.name = JSON.stringify({
                token: "ok",
                exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
                uid: user.uid || user.id || "",
                email: user.email || "",
                name: user.name || "",
                role: user.role || ""
            });
        } catch (e) {}

        try { localStorage.setItem("adminUser", JSON.stringify(user)); } catch (e) {}
        try { localStorage.setItem("bd_admin_unlocked", "true"); } catch (e) {}
    }

    function clearAdminSession() {
        try {
            const s = JSON.parse(window.name) || {};
            delete s.token;
            delete s.exp;
            window.name = JSON.stringify(s);
        } catch (e) {
            try { window.name = ""; } catch (_) {}
        }
        try { localStorage.removeItem("bd_admin_unlocked"); } catch (e) {}
        try { localStorage.removeItem("adminUser"); } catch (e) {}
    }

    /* ------------------------------------------------------------
       Cross-tab sign-out (admin state only — Firebase Auth handles user)
       ------------------------------------------------------------ */
    function broadcastSignOut() {
        try {
            localStorage.setItem(
                SIGNOUT_BROADCAST_KEY,
                Date.now() + ":" + Math.random().toString(36).slice(2)
            );
        } catch (e) {}
        try {
            const bc = new BroadcastChannel(AUTH_CHANNEL_NAME);
            bc.postMessage({ type: "signout" });
            bc.close();
        } catch (e) {}
    }

    function setupCrossTabSignOut() {
        function handleRemoteSignOut() {
            clearAdminSession();
            const menu = document.getElementById("settingsMenu");
            if (menu) menu.classList.remove("open");
            const btn = document.getElementById("settingsBtn");
            if (btn) btn.setAttribute("aria-expanded", "false");
            // Firebase's own onAuthStateChanged will handle UI + gate.
        }

        window.addEventListener("storage", function (event) {
            if (event.key === SIGNOUT_BROADCAST_KEY && event.newValue) return handleRemoteSignOut();
            if (event.key === LOGGED_USER_KEY && !event.newValue)     return handleRemoteSignOut();
        });

        try {
            const bc = new BroadcastChannel(AUTH_CHANNEL_NAME);
            bc.addEventListener("message", function (e) {
                if (e && e.data && e.data.type === "signout") {
                    handleRemoteSignOut();
                }
            });
        } catch (e) {}
    }

    /* ------------------------------------------------------------
       2. Apply Role to UI
       ------------------------------------------------------------ */
    function applyRole(role) {
        document.documentElement.setAttribute("data-role", role);

        document.querySelectorAll(".role-option").forEach(opt => {
            const active = opt.dataset.role === role;
            opt.classList.toggle("active", active);
            opt.setAttribute("aria-checked", String(active));
        });

        const adminBtn = document.getElementById("adminDashboardBtn");
        if (adminBtn) adminBtn.hidden = role !== "admin";

        document.dispatchEvent(new CustomEvent("bdrolechange", { detail: { role } }));
    }

    /* ------------------------------------------------------------
       3. Theme Management
       ------------------------------------------------------------ */
    function getStoredTheme() {
        try {
            const v = localStorage.getItem(THEME_KEY);
            if (v === "dark" || v === "light") return v;
        } catch (e) {}
        if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
        return "light";
    }

    function applyTheme(theme) {
        const safe = theme === "dark" ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", safe);
        document.querySelectorAll(".theme-option").forEach(opt => {
            const active = opt.dataset.themeChoice === safe;
            opt.classList.toggle("active", active);
            opt.setAttribute("aria-checked", String(active));
        });
    }

    function setTheme(theme) {
        const safe = theme === "dark" ? "dark" : "light";
        try { localStorage.setItem(THEME_KEY, safe); } catch (e) {}
        applyTheme(safe);
        document.dispatchEvent(new CustomEvent("bdthemechange", { detail: { theme: safe } }));
        return safe;
    }

    function setupTheme() {
        applyTheme(getStoredTheme());
        document.querySelectorAll(".theme-option").forEach(opt => {
            opt.addEventListener("click", function (e) {
                e.stopPropagation();
                setTheme(this.dataset.themeChoice);
            });
        });
        if (window.matchMedia) {
            const mq = window.matchMedia("(prefers-color-scheme: dark)");
            mq.addEventListener("change", e => {
                let stored = null;
                try { stored = localStorage.getItem(THEME_KEY); } catch (err) {}
                if (stored === "dark" || stored === "light") return;
                applyTheme(e.matches ? "dark" : "light");
            });
        }
    }

    /* ------------------------------------------------------------
       4. UI Helpers
       ------------------------------------------------------------ */
    function getInitials(name) {
        const n = String(name || "").trim();
        if (!n) return "?";
        const parts = n.split(/\s+/);
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    function displayNameOf(user) {
        if (!user) return "";
        const composed = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
        return user.name || user.displayName || user.fullName || composed || "";
    }

    function greetingNameOf(user) {
        if (!user) return "";
        const full = (user.name || user.displayName || user.fullName || "").trim();
        if (full) {
            const parts = full.split(/\s+/);
            if (parts.length <= 1) return parts[0] || "";
            return parts.slice(0, -1).join(" ");
        }
        return (user.firstName || "").trim();
    }

    function applyLoggedInUser(user) {
        const gearEl      = document.getElementById("settingsGearIcon");
        const initialsEl  = document.getElementById("settingsUserInitials");
        const userBlock   = document.getElementById("settingsUserBlock");
        const userAvatar  = document.getElementById("settingsUserAvatar");
        const userName    = document.getElementById("settingsUserName");
        const userEmpEl   = document.getElementById("settingsUserEmpId");
        const signOutBtn  = document.getElementById("signOutBtn");
        const settingsBtn = document.getElementById("settingsBtn");

        if (!user) {
            if (initialsEl) { initialsEl.hidden = true; initialsEl.textContent = "--"; }
            if (gearEl) gearEl.hidden = false;
            if (userBlock) userBlock.hidden = true;
            if (signOutBtn) signOutBtn.hidden = true;
            if (settingsBtn) {
                settingsBtn.setAttribute("aria-label", "Open settings");
                settingsBtn.title = "Settings";
            }
            try { localStorage.removeItem(DISPLAY_NAME_KEY); } catch (e) {}
        } else {
            const fullName  = displayNameOf(user);
            const initials  = getInitials(fullName || user.empId || user.email || "");

            if (gearEl) gearEl.hidden = true;
            if (initialsEl) {
                initialsEl.textContent = initials || "?";
                initialsEl.hidden = false;
                initialsEl.title = fullName || "Signed in";
            }
            if (userBlock) userBlock.hidden = false;
            if (userAvatar) userAvatar.textContent = initials || "?";
            if (userName) userName.textContent = fullName || "Signed in";
            if (userEmpEl) {
                userEmpEl.textContent = user.empId
                    ? `EMP ${user.empId}`
                    : (user.email || "");
            }
            if (signOutBtn) signOutBtn.hidden = false;
            if (settingsBtn) {
                settingsBtn.setAttribute("aria-label", `Account menu for ${fullName || "user"}`);
                settingsBtn.title = fullName || "Account";
            }
            try {
                const cacheName = greetingNameOf(user);
                if (cacheName) localStorage.setItem(DISPLAY_NAME_KEY, cacheName);
            } catch (e) {}
        }

        applyRole(getUserRoleFromSession());
        document.dispatchEvent(new CustomEvent("bdtools:user-changed", { detail: { user: user || null } }));
    }

    function waitForFirestore(timeoutMs = 6000) {
        return new Promise((resolve) => {
            const start = Date.now();
            (function tick() {
                const db = firestore();
                if (db) return resolve(db);
                if (Date.now() - start > timeoutMs) return resolve(null);
                setTimeout(tick, 150);
            })();
        });
    }

    /* ------------------------------------------------------------
       5. User Lookup (Firebase Auth aware)
       ------------------------------------------------------------ */
    function buildUserFromDoc(docId, data, source, authUser) {
        return {
            id:             docId,
            uid:            (authUser && authUser.uid) || data.uid || docId,
            empId:          data.empId || data.employeeId || data.emp_id || "",
            firstName:      data.firstName || "",
            lastName:       data.lastName  || "",
            name:           data.name || data.displayName || data.fullName ||
                            (authUser && authUser.displayName) || "",
            email:          data.email || (authUser && authUser.email) || "",
            role:           data.role  || "User",
            queue:          data.queue || "",
            currentQueue:   data.currentQueue  || "",
            primaryQueue:   data.primaryQueue  || "",
            secondaryQueue: data.secondaryQueue || "",
            supervisor:     data.supervisor || "",
            phone:          data.phone || "",
            title:          data.title || "",
            department:     data.department || "",
            location:       data.location || data.region || "",
            mustChangePassword:
                data.mustChangePassword === true ||
                data.mustChangePassword === "true" ||
                data.must_change_password === true ||
                data.must_change_password === "true" ||
                data.forcePasswordChange === true ||
                data.forcePasswordChange === "true",
            _source:        source
        };
    }

    async function findEmployeeByAuth(authUser) {
        const db = await waitForFirestore();
        if (!db || !authUser) return null;

        const uid   = authUser.uid;
        const email = String(authUser.email || "").trim().toLowerCase();

        for (const col of USER_LOOKUP_COLLECTIONS) {
            // 1) direct doc-by-uid
            try {
                const docSnap = await db.collection(col.name).doc(uid).get();
                if (docSnap.exists) {
                    return buildUserFromDoc(docSnap.id, docSnap.data() || {}, col.name, authUser);
                }
            } catch (e) { /* ignore */ }

            // 2) where uid == authUser.uid
            try {
                const snap = await db.collection(col.name).where("uid", "==", uid).limit(1).get();
                if (!snap.empty) {
                    const d = snap.docs[0];
                    return buildUserFromDoc(d.id, d.data() || {}, col.name, authUser);
                }
            } catch (e) { /* ignore */ }

            // 3) where email == authUser.email (lowercase)
            if (email) {
                try {
                    const snap = await db.collection(col.name).where("email", "==", email).limit(1).get();
                    if (!snap.empty) {
                        const d = snap.docs[0];
                        return buildUserFromDoc(d.id, d.data() || {}, col.name, authUser);
                    }
                } catch (e) { /* ignore */ }
            }
        }
        return null;
    }

    /* ------------------------------------------------------------
       6. User Login Gate (Firebase Email + Password)
       ------------------------------------------------------------ */
    function setupUserLogin() {
        const gate      = document.getElementById("userLoginGate");
        const form      = document.getElementById("userLoginForm");
        const emailIn   = document.getElementById("userLoginEmail");
        const passIn    = document.getElementById("userLoginPassword");
        const error     = document.getElementById("userLoginError");
        const submit    = document.getElementById("userLoginSubmit");
        const signOut   = document.getElementById("signOutBtn");
        const toggleBtn = document.getElementById("userLoginToggle");
        if (!gate || !form) return;

        function open() {
            gate.hidden = false;
            if (error) error.textContent = "";
            if (submit) { submit.classList.remove("loading"); submit.disabled = false; }
            setTimeout(() => emailIn && emailIn.focus(), 80);
        }
        function close() { gate.hidden = true; }

        window.bdUserLoginGate = { open, close };

        // password visibility toggle
        if (toggleBtn && passIn) {
            toggleBtn.addEventListener("click", function () {
                const showing = passIn.type === "text";
                passIn.type = showing ? "password" : "text";
                toggleBtn.textContent = showing ? "Show" : "Hide";
                toggleBtn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
            });
        }

        // sign out
        if (signOut) {
            signOut.hidden = false;
            signOut.addEventListener("click", async function (e) {
                e.preventDefault();
                e.stopPropagation();

                const menu = document.getElementById("settingsMenu");
                if (menu) menu.classList.remove("open");
                const btn = document.getElementById("settingsBtn");
                if (btn) btn.setAttribute("aria-expanded", "false");

                clearAdminSession();

                try {
                    if (window.firebase && firebase.auth) {
                        await firebase.auth().signOut();
                    }
                } catch (err) {
                    console.warn("[header.js] signOut failed:", err);
                }

                clearStoredUser();
                broadcastSignOut();
                applyLoggedInUser(null);

                // Ensure the password-change modal can't linger on top of the login gate.
                if (window.bdPasswordChangeModal) window.bdPasswordChangeModal.close();

                open();
            });
        }

        // submit → firebase email + password
        form.addEventListener("submit", async function (e) {
            e.preventDefault();
            if (error) error.textContent = "";

            const email    = (emailIn && emailIn.value || "").trim().toLowerCase();
            const password = (passIn && passIn.value) || "";

            if (!email) {
                if (error) error.textContent = "Please enter your email.";
                emailIn && emailIn.focus();
                return;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                if (error) error.textContent = "Please enter a valid email address.";
                emailIn && emailIn.focus();
                return;
            }
            if (!password) {
                if (error) error.textContent = "Please enter your password.";
                passIn && passIn.focus();
                return;
            }

            if (submit) { submit.disabled = true; submit.classList.add("loading"); }

            try {
                if (!window.firebase || !firebase.auth) {
                    throw new Error("Auth service not ready. Please try again.");
                }

                const cred     = await firebase.auth().signInWithEmailAndPassword(email, password);
                const authUser = cred.user;

                const user = await findEmployeeByAuth(authUser);

                const finalUser = user || {
                    uid:   authUser.uid,
                    email: authUser.email || email,
                    name:  authUser.displayName || email.split("@")[0],
                    role:  "User"
                };

                persistUser(finalUser);
                applyLoggedInUser(finalUser);
                close();

                // First-login guard — block app boot until password is replaced.
                if (finalUser.mustChangePassword) {
                    if (window.bdPasswordChangeModal) {
                        window.bdPasswordChangeModal.open(finalUser);
                    }
                    return;
                }

                if (typeof window.bdToolsUserReady === "function") {
                    window.bdToolsUserReady();
                } else {
                    window.dispatchEvent(new Event("bdtools:user-ready"));
                }
            } catch (err) {
                console.error("[header.js] login failed:", err);
                let msg = "Sign in failed. Please try again.";
                switch (err.code) {
                    case "auth/invalid-email":        msg = "That email address is not valid."; break;
                    case "auth/user-not-found":
                    case "auth/wrong-password":
                    case "auth/invalid-credential":
                    case "auth/invalid-login-credentials":
                        msg = "Incorrect email or password."; break;
                    case "auth/user-disabled":        msg = "This account has been disabled. Contact DSS."; break;
                    case "auth/too-many-requests":    msg = "Too many attempts. Please try again in a few minutes."; break;
                    case "auth/network-request-failed": msg = "Network error. Check your connection."; break;
                    default:
                        if (err.message && err.message.includes("Auth service")) msg = err.message;
                }
                if (error) error.textContent = msg;
            } finally {
                if (submit) { submit.disabled = false; submit.classList.remove("loading"); }
            }
        });

        // NOTE: do NOT auto-open here — the auth state listener decides
    }

    /* ------------------------------------------------------------
       7. Firebase Auth state — single source of truth
       ------------------------------------------------------------ */
    function setupAuthListener() {
        if (!window.firebase || !firebase.auth) {
            setTimeout(setupAuthListener, 200);
            return;
        }
        if (setupAuthListener._bound) return;
        setupAuthListener._bound = true;

        // Safety net: if firebase never fires, show the gate
        const fallbackTimer = setTimeout(() => {
            if (!getStoredUser() && window.bdUserLoginGate) {
                window.bdUserLoginGate.open();
            }
        }, 4000);

        firebase.auth().onAuthStateChanged(async (authUser) => {
            clearTimeout(fallbackTimer);

            // ---- Signed out ----
            if (!authUser) {
                clearStoredUser();
                applyLoggedInUser(null);
                if (window.bdPasswordChangeModal) window.bdPasswordChangeModal.close();
                if (window.bdUserLoginGate) window.bdUserLoginGate.open();
                return;
            }

            // ---- Signed in ----
            const cached = getStoredUser();

            // Fast path: cached profile matches this auth uid → use it
            if (cached && cached.uid === authUser.uid) {
                applyLoggedInUser(cached);
                if (window.bdUserLoginGate) window.bdUserLoginGate.close();

                if (cached.mustChangePassword) {
                    if (window.bdPasswordChangeModal) {
                        window.bdPasswordChangeModal.open(cached);
                    }
                    return; // do NOT fire user-ready
                }

                setTimeout(() => {
                    if (typeof window.bdToolsUserReady === "function") window.bdToolsUserReady();
                    else window.dispatchEvent(new Event("bdtools:user-ready"));
                }, 0);
                return;
            }

            // Slow path: look up the profile in Firestore
            let profile = null;
            try {
                profile = await findEmployeeByAuth(authUser);
            } catch (err) {
                console.warn("[header.js] profile lookup failed:", err);
            }

            const finalUser = profile || {
                uid:   authUser.uid,
                email: authUser.email || "",
                name:  authUser.displayName ||
                       (authUser.email ? authUser.email.split("@")[0] : "User"),
                role:  "User"
            };

            persistUser(finalUser);
            applyLoggedInUser(finalUser);
            if (window.bdUserLoginGate) window.bdUserLoginGate.close();

            if (finalUser.mustChangePassword) {
                if (window.bdPasswordChangeModal) {
                    window.bdPasswordChangeModal.open(finalUser);
                }
                return; // do NOT fire user-ready
            }

            setTimeout(() => {
                if (typeof window.bdToolsUserReady === "function") window.bdToolsUserReady();
                else window.dispatchEvent(new Event("bdtools:user-ready"));
            }, 0);
        });
    }

    /* ------------------------------------------------------------
       8. Settings Dropdown
       ------------------------------------------------------------ */
    function setupSettings() {
        const button = document.getElementById("settingsBtn");
        const menu = document.getElementById("settingsMenu");
        const adminBtn = document.getElementById("adminDashboardBtn");
        if (!button || !menu) return;

        const roleLabelEl = document.getElementById("roleLabel");
        if (roleLabelEl) {
            const roleGroup = roleLabelEl.closest(".settings-group");
            if (roleGroup) roleGroup.remove();
        }

        applyRole(getUserRoleFromSession());

        function close() {
            menu.classList.remove("open");
            button.setAttribute("aria-expanded", "false");
        }

        button.addEventListener("click", e => {
            e.preventDefault();
            e.stopPropagation();
            const open = menu.classList.toggle("open");
            button.setAttribute("aria-expanded", String(open));
        });

        if (adminBtn) {
            adminBtn.addEventListener("click", e => {
                e.preventDefault();
                e.stopPropagation();

                if (getUserRoleFromSession() !== "admin") return;

                const user = getStoredUser();
                if (!user) return;

                setAdminSession(user);

                close();
                window.location.href = ADMIN_URL;
            });
        }

        document.addEventListener("click", e => {
            if (!e.target.closest(".settings-wrapper")) close();
        });
    }

        /* ------------------------------------------------------------
       8b. Nav dropdowns (Directory + Tools + About)
           Hover to open on desktop; click to toggle on touch/keyboard.
       ------------------------------------------------------------ */
    function setupNavDropdowns() {
        const wrappers = Array.from(document.querySelectorAll(".nav-dropdown-wrapper"));
        if (!wrappers.length) return;

        const hoverCapable = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
        const closeTimers = new WeakMap();
        const HOVER_CLOSE_DELAY = 180;

        function parts(wrapper) {
            return {
                btn:  wrapper.querySelector(".nav-item.has-dropdown"),
                menu: wrapper.querySelector(".dropdown-panel")
            };
        }

        function clearCloseTimer(wrapper) {
            const t = closeTimers.get(wrapper);
            if (t) { clearTimeout(t); closeTimers.delete(wrapper); }
        }

        function openWrapper(wrapper) {
            const { btn, menu } = parts(wrapper);
            if (!btn || !menu) return;
            clearCloseTimer(wrapper);

            // Close every other wrapper immediately
            wrappers.forEach(w => {
                if (w === wrapper) return;
                const p = parts(w);
                if (!p.btn || !p.menu) return;
                clearCloseTimer(w);
                p.menu.classList.remove("open");
                p.btn.classList.remove("open");
                p.btn.setAttribute("aria-expanded", "false");
            });

            menu.classList.add("open");
            btn.classList.add("open");
            btn.setAttribute("aria-expanded", "true");
        }

        function closeWrapper(wrapper, immediate) {
            const { btn, menu } = parts(wrapper);
            if (!btn || !menu) return;
            clearCloseTimer(wrapper);

            const doClose = () => {
                menu.classList.remove("open");
                btn.classList.remove("open");
                btn.setAttribute("aria-expanded", "false");
                closeTimers.delete(wrapper);
            };

            if (immediate) doClose();
            else closeTimers.set(wrapper, setTimeout(doClose, HOVER_CLOSE_DELAY));
        }

        wrappers.forEach(wrapper => {
            const { btn, menu } = parts(wrapper);
            if (!btn || !menu) return;

            // ---- Hover (desktop only) ----
            if (hoverCapable) {
                wrapper.addEventListener("mouseenter", () => openWrapper(wrapper));
                wrapper.addEventListener("mouseleave", () => closeWrapper(wrapper, false));
            }

            // ---- Click (touch + explicit activation) ----
            btn.addEventListener("click", e => {
                e.preventDefault();
                e.stopPropagation();

                if (hoverCapable) {
                    // Panel is normally opened by hover. A click just ensures it's open.
                    openWrapper(wrapper);
                } else {
                    // Touch / no-hover: toggle
                    if (menu.classList.contains("open")) closeWrapper(wrapper, true);
                    else openWrapper(wrapper);
                }
            });

            // ---- Keyboard: open on focus ----
            btn.addEventListener("focus", () => {
                if (hoverCapable) openWrapper(wrapper);
            });

            // ---- Keyboard: close when focus leaves the whole wrapper ----
            wrapper.addEventListener("focusout", () => {
                // Defer so we can see where focus actually lands
                setTimeout(() => {
                    if (!wrapper.contains(document.activeElement)) {
                        closeWrapper(wrapper, false);
                    }
                }, 0);
            });

            // ---- Close after link click ----
            menu.querySelectorAll("a").forEach(link => {
                link.addEventListener("click", () => closeWrapper(wrapper, true));
            });
        });

        // ---- Escape closes everything ----
        document.addEventListener("keydown", e => {
            if (e.key === "Escape") {
                wrappers.forEach(w => closeWrapper(w, true));
            }
        });

        // ---- Outside click closes everything (touch + keyboard) ----
        document.addEventListener("click", e => {
            if (!e.target.closest(".nav-dropdown-wrapper")) {
                wrappers.forEach(w => closeWrapper(w, true));
            }
        });
    }
    /* ------------------------------------------------------------
       9. Navigation (direct buttons + active state)
       ------------------------------------------------------------ */
    function setupNavigation() {
        const currentPage = window.location.pathname.split("/").pop().toLowerCase();

        function syncActiveState() {
            document.querySelectorAll(".brand-nav .nav-item").forEach(n => n.classList.remove("active"));

            const dropdownOwnerId = DROPDOWN_PAGES[currentPage];
            if (dropdownOwnerId) {
                const owner = document.getElementById(dropdownOwnerId);
                if (owner) owner.classList.add("active");
                return;
            }

            document.querySelectorAll(".brand-nav .nav-item").forEach(item => {
                const dest = NAV_DEST[item.dataset.nav];
                if (dest && currentPage === dest.toLowerCase()) item.classList.add("active");
            });
        }
        syncActiveState();

        if (setupNavigation._delegated) return;
        setupNavigation._delegated = true;

        document.addEventListener("click", function (e) {
            const item = e.target.closest(".brand-nav .nav-item");
            if (!item) return;
            if (item.classList.contains("has-dropdown")) return;

            const dest = NAV_DEST[item.dataset.nav];
            if (!dest) return;

            document.querySelectorAll(".brand-nav .nav-item")
                .forEach(n => n.classList.remove("active"));
            item.classList.add("active");
            window.location.href = dest;
        });
    }

    /* ------------------------------------------------------------
       10. Notification System
       ------------------------------------------------------------ */
    function getSeenAnnouncements() {
        try { return JSON.parse(localStorage.getItem(VIEWED_KEY)) || {}; } catch (e) { return {}; }
    }
    function setSeenAnnouncements(map) {
        try { localStorage.setItem(VIEWED_KEY, JSON.stringify(map)); } catch (e) {}
    }
    function getUserScopeKey() {
        const user = getStoredUser();
        if (!user) return null;
        const key = String(user.uid || user.empId || user.email || "").trim().toLowerCase();
        return key || null;
    }

    function getHelpIds() {
        try {
            const owner = getUserScopeKey();
            if (!owner) return [];
            const arr = JSON.parse(localStorage.getItem(HELP_IDS_KEY)) || [];
            if (!Array.isArray(arr)) return [];
            return arr
                .filter(function (entry) { return entry && entry.id && entry.owner === owner; })
                .map(function (entry) { return entry.id; });
        } catch (_) { return []; }
    }

    function getSeenHelp() {
        try {
            const owner = getUserScopeKey();
            if (!owner) return {};
            const all = JSON.parse(localStorage.getItem(HELP_SEEN_KEY)) || {};
            const scoped = all && typeof all === "object" ? all[owner] : null;
            return scoped && typeof scoped === "object" ? scoped : {};
        } catch (_) { return {}; }
    }

    function setSeenHelp(map) {
        try {
            const owner = getUserScopeKey();
            if (!owner) return;
            const all = JSON.parse(localStorage.getItem(HELP_SEEN_KEY)) || {};
            const store = all && typeof all === "object" ? all : {};
            store[owner] = map;
            localStorage.setItem(HELP_SEEN_KEY, JSON.stringify(store));
        } catch (_) {}
    }

    function isPublishedDoc(data) {
        return data && (data.published === true || data.published === "true" || data.published === 1);
    }

    function announcementStamp(doc) {
        const data = doc.data() || {};
        const u = data.updatedAt;
        let s = "";
        if (u) {
            if (typeof u.toMillis === "function") s = String(u.toMillis());
            else if (typeof u.seconds === "number") s = String(u.seconds * 1000);
            else s = String(u);
        }
        if (!s) s = String(data.date || "");
        if (!s) s = (data.title || "") + "|" + (data.message || "");
        return s;
    }

    function renderNotifications() {
        const list = document.getElementById("notificationList");
        const badge = document.getElementById("sharedNotificationBadge");
        const btn = document.getElementById("sharedNotificationBtn");
        if (!list || !badge) return;

        currentNotifications.sort((a, b) => b.rawTime - a.rawTime);
        const unreadCount = currentNotifications.filter(n => n.unread).length;

        if (unreadCount > 0) {
            badge.textContent = unreadCount > 9 ? "9+" : String(unreadCount);
            badge.hidden = false;
        } else {
            badge.hidden = true;
        }

        if (btn) btn.title = unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications";

        if (!currentNotifications.length) {
            list.innerHTML = `<div class="notif-empty">No notifications yet.</div>`;
            return;
        }

        list.innerHTML = currentNotifications.map(n => {
            const unreadClass = n.unread ? " unread" : "";
            const iconClass = n.type === "help" ? "help" : "announcement";
            const iconFA = n.type === "help" ? "fa-solid fa-circle-question" : "fa-solid fa-bullhorn";

            return `
                <button class="notif-item${unreadClass}" data-id="${esc(n.id)}" data-type="${esc(n.type)}">
                    <span class="notif-icon ${iconClass}"><i class="${iconFA}"></i></span>
                    <span class="notif-content">
                        <span class="notif-title">${esc(n.title)}</span>
                        <span class="notif-desc">${esc(n.desc)}</span>
                        <span class="notif-time">${esc(n.timeStr)}</span>
                    </span>
                </button>
            `;
        }).join("");

        list.querySelectorAll(".notif-item").forEach(item => {
            item.addEventListener("click", function(e) {
                e.stopPropagation();
                const type = this.dataset.type;
                const id = this.dataset.id;

                if (type === "announcement") {
                    const seen = getSeenAnnouncements();
                    seen[id] = Date.now();
                    setSeenAnnouncements(seen);
                } else if (type === "help") {
                    const seen = getSeenHelp();
                    seen[id] = Date.now();
                    setSeenHelp(seen);
                }

                const obj = currentNotifications.find(n => n.id === id);
                if (obj) obj.unread = false;
                renderNotifications();

                document.getElementById("notificationDropdown").classList.remove("open");

                if (type === "help") {
                    const helpBtn = document.getElementById("footerHelpBtn");
                    if (helpBtn) {
                        helpBtn.click();
                        setTimeout(() => {
                            const mineTab = document.querySelector('[data-help-tab="mine"]');
                            if (mineTab) mineTab.click();
                        }, 100);
                    } else {
                        window.location.href = "index.html";
                    }
                } else {
                    if (window.BDNotificationModal && obj.originalData) {
                        window.BDNotificationModal.open(obj.originalData);
                    } else {
                        window.location.href = "index.html";
                    }
                }
            });
        });
    }

    function markAllRead() {
        const seenA = getSeenAnnouncements();
        const seenH = getSeenHelp();
        const now = Date.now();

        currentNotifications.forEach(n => {
            if (n.type === "announcement") seenA[n.id] = now;
            if (n.type === "help") seenH[n.id] = now;
            n.unread = false;
        });

        setSeenAnnouncements(seenA);
        setSeenHelp(seenH);
        renderNotifications();
    }

    function subscribeToAnnouncements() {
        const db = firestore();
        if (!db || announcementsUnsubscribe) return;

        announcementsUnsubscribe = db.collection(ANNOUNCEMENTS_COLLECTION)
            .onSnapshot(snap => {
                const seen = getSeenAnnouncements();
                const newAnns = [];
                const allPublished = [];

                snap.forEach(doc => {
                    const data = doc.data() || {};
                    if (!isPublishedDoc(data)) return;

                    allPublished.push({ id: doc.id, ...data });

                    const key = doc.id + "::" + announcementStamp(doc);
                    const isUnread = !seen[key];

                    let rawTime = 0;
                    if (data.updatedAt && typeof data.updatedAt.toMillis === "function") {
                        rawTime = data.updatedAt.toMillis();
                    } else {
                        rawTime = Date.now();
                    }

                    newAnns.push({
                        id: key,
                        type: "announcement",
                        title: data.title || "New Announcement",
                        desc: data.message || "A new update has been posted.",
                        rawTime: rawTime,
                        timeStr: data.date || "Recently",
                        unread: isUnread,
                        originalData: data
                    });
                });

                allPublished.sort((a, b) => {
                    const tA = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
                    const tB = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
                    return tB - tA;
                });

                const formattedSlides = allPublished.map((post, index) => {
                    const catMeta = SLIDES.find(s => s.key === post.category) || SLIDES[0];
                    return {
                        index: index,
                        meta: { key: post.category || "general", icon: catMeta.icon, label: catMeta.label },
                        content: {
                            eyebrow: post.eyebrow || "Normal",
                            title:   post.title   || "",
                            date:    post.date    || "",
                            message: post.message || "",
                            button:  post.button  || "View Details"
                        }
                    };
                });

                window.BDUpdateData = formattedSlides;

                currentNotifications = currentNotifications.filter(n => n.type !== "announcement").concat(newAnns);
                renderNotifications();
            }, err => console.warn("[header.js] announcements listener failed:", err));
    }

    function subscribeToHelp() {
        const db = firestore();
        const ids = getHelpIds();
        if (!db || !ids.length || helpUnsubscribe) return;

        helpUnsubscribe = db.collection(HELP_COLLECTION)
            .where(firebase.firestore.FieldPath.documentId(), "in", ids.slice(0, 30))
            .onSnapshot(snap => {
                const seen = getSeenHelp();
                const newHelp = [];

                snap.forEach(doc => {
                    const data = doc.data();
                    if (!data.adminReply) return;

                    const repliedAt = data.adminReplyAt?.toDate ? data.adminReplyAt.toDate() : new Date();
                    const seenAt = seen[doc.id] || 0;
                    const isUnread = repliedAt.getTime() > seenAt;

                    newHelp.push({
                        id: doc.id,
                        type: "help",
                        title: "Reply from DSS Team",
                        desc: data.adminReply,
                        rawTime: repliedAt.getTime(),
                        timeStr: timeAgo(repliedAt),
                        unread: isUnread
                    });
                });

                currentNotifications = currentNotifications.filter(n => n.type !== "help").concat(newHelp);
                renderNotifications();
            }, err => console.warn("[header.js] help listener failed:", err));
    }

    function setupSharedNotifications() {
        const btn = document.getElementById("sharedNotificationBtn");
        const dropdown = document.getElementById("notificationDropdown");
        const markAllBtn = document.getElementById("markAllReadBtn");
        if (!btn || !dropdown) return;

        btn.addEventListener("click", e => {
            e.preventDefault();
            e.stopPropagation();
            dropdown.classList.toggle("open");
        });

        document.addEventListener("click", e => {
            if (!dropdown.contains(e.target) && !btn.contains(e.target)) {
                dropdown.classList.remove("open");
            }
        });

        if (markAllBtn) markAllBtn.addEventListener("click", e => { e.stopPropagation(); markAllRead(); });

        (function waitForFirebase() {
            if (firestore()) { subscribeToAnnouncements(); subscribeToHelp(); return; }
            setTimeout(waitForFirebase, 250);
        })();

        window.addEventListener("bdtools:firebase-ready", () => {
            subscribeToAnnouncements();
            subscribeToHelp();
        });
    }

       /* ------------------------------------------------------------
       10b. Help notifications — scope to the signed-in user
       ------------------------------------------------------------ */
    function teardownHelpSubscription() {
        if (helpUnsubscribe) {
            try { helpUnsubscribe(); } catch (_) {}
            helpUnsubscribe = null;
        }
        currentNotifications = currentNotifications.filter(function (n) { return n.type !== "help"; });
        renderNotifications();
    }

    document.addEventListener("bdtools:user-changed", function () {
        teardownHelpSubscription();
        (function retry() {
            if (firestore()) subscribeToHelp();
            else setTimeout(retry, 250);
        })();
    });

    /* ------------------------------------------------------------
       11. Global Search
       ------------------------------------------------------------ */
    const DSS_GUIDE_BASE_PATH = "/Decision-Support-SystemV2/";
    const DSS_GUIDE_GROUPS = {
        billing: "Billing Dispute", pricing: "Pricing General", surcharge: "Surcharges",
        account: "Account Handling", paud: "PAUD Queue", other: "Other Operational"
    };

const DSS_GUIDE_CATALOG = [
    ["Debtor Update per BOL", "guides/Billing%20Dispute%20Guides/debtor-update-per-bol/debtor-update-per-bol.html", "Follow BOL terms to determine the correct debtor and ensure accurate billing setup.", "billing"],
    ["Debtor Update per LOA", "guides/Billing%20Dispute%20Guides/debtor-update-per-loa/debtor-update-per-loa.html", "Use LOA to evaluate debtor update requests and determine the correct billing action.", "billing"],
    ["Debtor Update per Reversal/Refusal", "guides/Billing%20Dispute%20Guides/debtor-update-per-rvsl/debtor-update-per-rvsl.html", "Evaluate reversal or refusal cases and determine the correct debtor and billing action.", "billing"],
    ["Weight Update per BOL", "guides/Billing%20Dispute%20Guides/weight-update-per-bol/weight-update-per-bol.html", "Evaluate BOL-based weight and pallet discrepancies to determine the correct action or routing.", "billing"],
    ["Service Level/Type Update per BOL", "guides/Billing%20Dispute%20Guides/service-level-type/service-level-type.html", "Evaluate service level disputes to confirm correct rating based on BOL details.", "billing"],
    ["Reference Number Update - Add/Edit/Delete", "guides/Billing%20Dispute%20Guides/reference-number/reference-number.html", "Manage reference number updates and ensure correct correction processing and invoice handling.", "billing"],
    ["Fuel Guide", "guides/Pricing%20Guides/fuel-guide/fuel-guide.html", "Review fuel-related pricing disputes using the correct guide and supporting validation steps.", "pricing"],
    ["Surcharge Guide", "guides/Pricing%20Guides/surcharge-guide/surcharge-guide.html", "Check surcharge disputes and verify the correct supporting logic before responding.", "pricing"],
    ["ePRT Guide", "guides/Pricing%20Guides/eprt-guide/eprt-guide.html", "Use ePRT guidance when pricing results need exception handling or escalation review.", "pricing"],
    ["ePRT Submission", "guides/Pricing%20Guides/eprt-submission/eprt-submission.html", "Open the submission page when the case already requires formal ePRT routing.", "pricing"],
    ["Checking EPRS", "guides/Pricing%20Guides/checking-eprs/checking-eprs.html", "Validate customer agreement and pricing setup using the EPRS reference tool.", "pricing"],
    ["Base Rater", "guides/Pricing%20Guides/base-rater/base-rater.html", "Open the base rating tool when pricing needs direct rate validation support.", "pricing"],
    ["Discount - AMC Guide", "guides/Pricing%20Guides/discount-amc-guide/discount-amc-guide.html", "Follow the premium decision flow for agreement checks, pricing exceptions, AMC handling, and rerate direction.", "pricing"],
    ["Courtesy Discount Guide", "guides/Pricing%20Guides/courtesy-discount/courtesy-discount.html", "Use this guide when the concern involves courtesy discount handling, review direction, or surcharge-related adjustment support.", "pricing"],
    ["High Cost Fee", "guides/Other%20Surcharge%20Guides/high-cost-fee/high-cost-fee.html", "Review high cost fee concerns and validate the appropriate surcharge handling.", "surcharge"],
    ["Peak Surcharge Fee", "guides/Other%20Surcharge%20Guides/peak-surcharge-fee/peak-surcharge-fee.html", "Review peak surcharge concerns and determine the correct handling for period-based charges.", "surcharge"],
    ["California Compliance", "guides/Other%20Surcharge%20Guides/california-compliance/california-compliance.html", "Review surcharge concerns tied to California compliance requirements and validation.", "surcharge"],
    ["Zip Service Charge", "guides/Other%20Surcharge%20Guides/zip-service-charge/zip-service-charge.html", "Validate location-based service charges and determine the appropriate surcharge action.", "surcharge"],
    ["Cross-Border Processing Fee", "guides/Other%20Surcharge%20Guides/cross-border-processing-fee/cross-border-processing-fee.html", "Review international processing fee concerns and validate the appropriate surcharge handling.", "surcharge"],
    ["Canadian Custom Inspection Fee", "guides/Other%20Surcharge%20Guides/canadian-custom-inspection-fee/canadian-custom-inspection-fee.html", "Review Canadian inspection-related fee concerns and validate the applicable fee.", "surcharge"],
    ["Canadian Surcharge Guide", "guides/Other%20Surcharge%20Guides/canadian-surcharge-guide/canadian-surcharge-guide.html", "Review Canada-related surcharge concerns and determine the correct pricing action.", "surcharge"],
    ["Weighing Service Fee", "guides/Other%20Surcharge%20Guides/weighing-service-guide/weighing-service-guide.html", "Review weighing service fee disputes and determine whether the charge should remain or be removed.", "surcharge"],
    ["NOST Guide", "guides/Other%20Surcharge%20Guides/nost-guide/nost-guide.html", "Review NOST disputes, validate pickup and dashboard details, and determine the correct account action.", "surcharge"],
    ["Sort & Segregate Guide", "guides/Other%20Surcharge%20Guides/sort-and-segregate-guide/sort-and-segregate-guide.html", "Validate Sort & Segregate disputes and determine the correct surcharge handling.", "surcharge"],
    ["Notify Fee Guide", "guides/Other%20Surcharge%20Guides/notify-fee-guide/notify-fee-guide.html", "Validate Notify Fee disputes and determine whether the notification charge should remain or be removed.", "surcharge"],
    ["Lumper Fee Guide", "guides/Other%20Surcharge%20Guides/lumper-fee-guide/lumper-fee-guide.html", "Handle Lumper fee disputes and validate the appropriate surcharge response and documentation.", "surcharge"],
    ["Storage Fee Guide", "guides/Other%20Surcharge%20Guides/storage-fee-guide/storage-fee-guide.html", "Validate storage fee disputes, calculations, supporting documents, and FedEx fault claims.", "surcharge"],
    ["Redelivery Handling Guide", "guides/Other%20Surcharge%20Guides/redelivery-handling-guide/redelivery-handling-guide.html", "Review second delivery attempts, receiving conditions, and customer refusal scenarios to validate the fee.", "surcharge"],
    ["Handling Inactive Account", "guides/Account%20Handling%20Guides/handling-notactive-guide/handling-notactive-guide.html", "Validate inactive, archived, deleted, or do-not-use accounts and determine the correct next action.", "account"],
    ["Creating Customer's Account", "guides/Account%20Handling%20Guides/creating-customer-account/creating-customer-account.html", "Follow the correct setup process when creating a new customer account.", "account"],
    ["Steps on How to Create an Account", "guides/Account%20Handling%20Guides/account-creation-steps/account-creation-steps.html", "Follow the structured step-by-step process for complete customer account creation.", "account"],
    ["Searching for Account Guide", "guides/Account%20Handling%20Guides/searching-account-guide/searching-account-guide.html", "Locate and validate the correct customer account before proceeding with account handling.", "account"],
    ["Updating SCAC/BU Guide", "guides/Account%20Handling%20Guides/updating-pt-scacbu-guide/updating-pt-scacbu-guide.html", "Validate SCAC/BU update requests and determine the correct correction and update steps.", "account"],
    ["Regions and EHOT Queue Guide", "guides/PAUD%20Guides/region-and-ehot-queue/region-and-ehot-queue.html", "Review and process region and EHOT queue requests including account, accessorial, service type, and related updates.", "paud"],
    ["TPLO Guide", "guides/PAUD%20Guides/tplo-guide/tplo-guide.html", "Handle TPLO requests including SPOC validation, account mapping, special account routing, and billing handling.", "paud"],
    ["TPHI Guide", "guides/PAUD%20Guides/tphi-guide/tphi-guide.html", "Follow the TEMP-SYS matching process to correctly map charge accounts and ensure proper debtor selection.", "paud"],
    ["PAUD / TPKN Guide", "guides/PAUD%20Guides/paud-tpkn-guide/paud-tpkn-guide.html", "Follow the process for replacing Shipper Code requests, including account validation, auto-rating, and corrections.", "paud"],
    ["CRAU — Request Decision Guide", "guides/PAUD%20Guides/crau-guide/crau-guide.html", "Handle CRAU requests through validation checks, request review, and the correct next action.", "paud"],
    ["PAUD-FPAY Guide", "guides/PAUD%20Guides/paud-fpay-guide/paud-fpay-guide.html", "Review payment-related handling, account validation, and proper PAUD-FPAY workflow decisions.", "paud"],
    ["COD (Collect on Delivery) Guide", "guides/PAUD%20Guides/cod-guide/cod-guide.html", "Handle COD additions or removals using BOL validation, LOA/CLP support, keywords, and automating steps.", "paud"],
    ["Invalid Consignee/Shipper Account (ISPD)", "guides/PAUD%20Guides/ispd-guide/ispd-guide.html", "Review ISPD queue requests, validate account discrepancies, and apply the correct ACR correction path.", "paud"],
    ["LMPB (Lumper Fee) Guide", "guides/PAUD%20Guides/lmpb-guide/lmpb-guide.html", "Handle Lumper fee requests, Sort & Segregate validation, prepaid/third-party handling, and CORR ACC processing.", "paud"],
    ["IRT1–PO Number & Division Validation", "guides/PAUD%20Guides/irt1-po-number-division-guide/irt1-po-number-division-guide.html", "Validate PO number and division information and determine the correct billing terms, account, and correction action.", "paud"],
    ["IRT/VSAT – Queue Guide", "guides/PAUD%20Guides/irt-vsat-guide/irt-vsat-guide.html", "Handle Graino, Rio Bravo, and Hino queue cases through validation, account mapping, and correction codes.", "paud"],
    ["SAF2 Guide – NMFC, Reweigh & Weight Validation", "guides/PAUD%20Guides/saf2-guide/saf2-guide.html", "Validate NMFC classifications, pallet and tare weights, reweigh certificates, and billing corrections.", "paud"],
    ["BLOA Guide – Accessorial & Terms Validation", "guides/PAUD%20Guides/bloa-guide/bloa-guide.html", "Validate accessorial terms against the Letter of Authority and determine the correct billing correction.", "paud"],
    ["PAT8 – Multi-Company Queue Guide", "guides/PAUD%20Guides/pat8-guide/pat8-guide.html", "Handle EMERSON, FLMRS, Harte Hanks, Two Value Fabrics, and accessorial removal requests.", "paud"],
    ["PAT7 – Special Invoice Review Guide", "guides/PAUD%20Guides/pat7-guide/pat7-guide.html", "Review special invoice handling, BOL imaging, reference edits, PO validation, and invoice posting actions.", "paud"],
    ["PARS – Parker Hannifin Queue Guide", "guides/PAUD%20Guides/pars-guide/pars-guide.html", "Validate Parker Hannifin debtor handling, consignee updates, rate comparisons, and correction code selection.", "paud"],
    ["CORT – Reconsignment Guide", "guides/PAUD%20Guides/cort-guide/cort-guide.html", "Handle reconsignment requests by validating weight, piece count, customer center, NEWP, and AUTO RATE requirements.", "paud"],
    ["HOT – EHOT Queue Requests", "guides/PAUD%20Guides/hot-ehot-queue-guide/hot-ehot-queue-guide.html", "Handle HOT/EHOT requests including storage disputes, shipment detail updates, routing, redelivery, GAMD, and REDOT.", "paud"],
    ["OVC — General Guideline", "guides/Other%20Guides/ovc-general-guide/ovc-general-guide.html", "Official OVC guideline for handling customer claims and disputes.", "other"],
    ["Reweigh — General Guide", "guides/Other%20Guides/reweigh-general-guide/reweigh-general-guide.html", "Decision guide for reweigh disputes and corrections.", "other"],
    ["Correction Code Guide", "guides/Other%20Guides/correction-code-guide/correction-code-guide.html", "Decision tree to determine the correct CORR CODE.", "other"],
    ["FedEx Direct Guide", "guides/Other%20Guides/fedex-direct-guide/fedex-direct-guide.html", "Decision tree for FedEx Direct disputes and validation.", "other"],
    ["Class Update Guide", "guides/Other%20Guides/class-update-guide/class-update-guide.html", "Decision tree for handling Class Update requests.", "other"],
    ["Rate & Volume Quote Guide", "guides/Other%20Guides/rate-volume-guide/rate-volume-guide.html", "Decision tree for validating LTL and Volume Quotes.", "other"],
    ["Save a Day Guide/Early Delivery Fee", "guides/Other%20Guides/shave-a-day-guide/shave-a-day-guide.html", "Verify SHAD fees, LOA and service level details, delivery status, and the correct service correction.", "other"],
    ["Verifying Tracking Number Guide", "guides/Other%20Guides/information-validation-guide/information-validation-guide.html", "Guide for validating freight tracking and shipment information.", "other"],
    ["Missing Documents Guide", "guides/Other%20Guides/missing-docs-guide/missing-docs-guide.html", "Guide for requesting missing BOL and supporting documents.", "other"],
    ["Keep or Remove Payment Guide", "guides/Other%20Guides/keep-or-remove-payment-guide/keep-or-remove-payment-guide.html", "Determine whether to keep or remove payment based on LOA, billing corrections, and pricing scenarios.", "other"],
    ["Demand Invoice Guide", "guides/Other%20Guides/demand-invoice-guide/demand-invoice-guide.html", "Structured decision flow for demand invoice cases, PRO checks, resend scenarios, and invoice types.", "other"],
    ["Recycled Pro Guide", "guides/Other%20Guides/recycled-pro-guide/recycled-pro-guide.html", "Identify recycled PRO issues, validate version history, and apply the correct resolution steps.", "other"],
    ["Employee Discount Guide", "guides/Other%20Guides/employee-discount-guide/employee-discount-guide.html", "Validate employee discount eligibility and determine the correct billing handling.", "other"],
    ["Void and Write Off Guide", "guides/Other%20Guides/void-and-wo-guide/void-and-wo-guide.html", "Follow the workflow for service errors, rebill scenarios, surcharge handling, PRO voiding, and write-offs.", "other"],
    ["Pro Number Suffix Guide", "guides/Other%20Guides/pro-no-suffix/pro-no-suffix.html", "Identify correct handling based on PRO number suffix, including F0, CO, YO, and non-revenue scenarios.", "other"],
    ["Volume Application Guide", "guides/Other%20Guides/volume-application/volume-application.html", "Review, validate, and process volume application requests using the correct workflow.", "other"],
    ["Expedited Shipment / Priority Plus Guide", "guides/Other%20Guides/priority-plus-guide/priority-plus-guide.html", "Review Priority Plus or Expedited Shipment disputes and validate rate, service, BOL, and LOA support.", "other"],
    ["Rerate Treatment Process Guide", "guides/Other%20Guides/rerate-treatment-process-guide/rerate-treatment-process-guide.html", "Determine the correct rerate treatment based on PRO age, pricing status, debtor updates, rebills, and corrections.", "other"],
    ["Inbond Fee Guide", "guides/Other%20Guides/inbond-fee-guide/inbond-fee-guide.html", "Validate Inbond fee disputes using BOL documentation and Cargo Care indicators.", "other"],
    ["Handling Fee Guide", "guides/Other%20Guides/handling-fee-guide/handling-fee-guide.html", "Validate Handling fee disputes involving usage, loading, unloading, assembly, and supporting documents.", "other"],
    ["ISPI — Mass Adjustment Guide", "guides/Other%20Guides/ispi-guide/ispi-guide.html", "Process mass adjustments including PRO entry, account changes, approvals, checks, and final processing.", "other"],
    ["All Shorts Guide", "guides/Other%20Guides/all-shorts-guide/all-shorts-guide.html", "Handle All Short and Partial Short disputes using shipment history, claims, LOA documentation, and piece counts.", "other"],
    ["Sales Write-Off Guide", "guides/Other%20Guides/sales-write-off-guide/sales-write-off-guide.html", "Review Sales Write-Off requests, validate PRO and debtor eligibility, and follow approval thresholds.", "other"],
    ["Write-off in CAPS — Step by Step Procedure", "guides/Other%20Guides/wo-process-caps-guide/wo-process-caps-guide.html", "Process write-offs in CAPS from Business Unit selection and PRO entry through comments, responses, and case closure.", "other"]
];

    const DSS_GUIDE_SEARCH_CACHE_KEY = "dssV2GlobalGuideSearchIndex_v3";
    const DSS_GUIDE_SEARCH_CACHE_TTL = 10 * 60 * 1000;

    let globalGuideSearchIndex = [];
    let globalGuideSearchReady = false;
    let globalGuideSearchPromise = null;

    function escapeSearchHtml(value) {
        return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }
    function normalizeSearchText(value) {
        return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
    }
    function getSearchRoot() {
        let root = document.querySelector(".global-search");
        if (!root) return null;
        let panel = root.querySelector(".global-search-results");
        if (!panel) {
            panel = document.createElement("div");
            panel.className = "global-search-results";
            panel.setAttribute("role", "listbox");
            panel.setAttribute("aria-label", "Guide search results");
            root.appendChild(panel);
        }
        return { root, panel };
    }
    function setSearchPanel(panel, html, open) { if (!panel) return; panel.innerHTML = html; panel.classList.toggle("open", Boolean(open)); }
    function showSearchLoading() { const ui = getSearchRoot(); if (!ui) return; setSearchPanel(ui.panel, `<div class="global-search-state"><span class="global-search-spinner" aria-hidden="true"></span><span>Loading guide library...</span></div>`, true); }
    function showSearchEmpty(query) { const ui = getSearchRoot(); if (!ui) return; setSearchPanel(ui.panel, `<div class="global-search-state empty"><span class="global-search-state-icon" aria-hidden="true">⌕</span><strong>No matching guides</strong><small>Try another guide name, topic, or keyword.</small></div>`, true); }
    function getCurrentPageGuideCards() { return Array.from(document.querySelectorAll(".guide-card")); }
    function extractGuideFromCard(card, sourceUrl, groupName) {
        if (!card) return null;
        const title = card.querySelector("h3")?.textContent?.replace(/\s+/g, " ").trim(); if (!title) return null;
        const description = card.querySelector(".lead, p")?.textContent?.replace(/\s+/g, " ").trim() || "";
        const keywords = card.getAttribute("data-search") || card.getAttribute("data-keywords") || "";
        let link = card.getAttribute("data-url") || ""; const anchor = card.querySelector("a[href]"); if (!link && anchor) link = anchor.getAttribute("href") || "";
        if (!link) return null;
        let absoluteGuideUrl;
        if (/^(?:https?:)?\/\//i.test(link)) absoluteGuideUrl = new URL(link, document.baseURI).href;
        else if (link.startsWith("/")) absoluteGuideUrl = new URL(link, document.baseURI).href;
        else if (/^guides\//i.test(link)) absoluteGuideUrl = new URL(link, document.baseURI).href;
        else absoluteGuideUrl = new URL(link, sourceUrl || document.baseURI).href;
        const searchable = normalizeSearchText([title, description, keywords, groupName || ""].join(" "));
        return { title, description, keywords, group: groupName || "Guide Library", url: absoluteGuideUrl, search: searchable };
    }
    function addGuideToIndex(guide, seen) {
        if (!guide || !guide.title || !guide.url) return;
        const key = guide.url.split("#")[0].toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        globalGuideSearchIndex.push(guide);
    }
    function loadCachedSearchIndex() {
        try {
            const raw = sessionStorage.getItem(DSS_GUIDE_SEARCH_CACHE_KEY);
            if (!raw) return false;
            const cached = JSON.parse(raw);
            if (!cached || !Array.isArray(cached.items)) return false;
            if (Date.now() - Number(cached.timestamp || 0) > DSS_GUIDE_SEARCH_CACHE_TTL) return false;
            globalGuideSearchIndex = cached.items;
            globalGuideSearchReady = globalGuideSearchIndex.length > 0;
            return globalGuideSearchReady;
        } catch (error) { return false; }
    }
    function saveSearchIndexCache() {
        try { sessionStorage.setItem(DSS_GUIDE_SEARCH_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), items: globalGuideSearchIndex })); } catch (error) {}
    }
    function buildStaticCatalogIndex(seen) {
        const base = window.location.origin + DSS_GUIDE_BASE_PATH;
        DSS_GUIDE_CATALOG.forEach(function (row) {
            const title = row[0], path = row[1], description = row[2], groupKey = row[3];
            const groupName = DSS_GUIDE_GROUPS[groupKey] || "Guide Library";
            let absoluteUrl; try { absoluteUrl = new URL(path, base).href; } catch (e) { return; }
            const searchable = normalizeSearchText([title, description, groupName].join(" "));
            addGuideToIndex({ title, description, keywords: "", group: groupName, url: absoluteUrl, search: searchable }, seen);
        });
    }
    async function buildGlobalGuideSearchIndex() {
        if (globalGuideSearchPromise) return globalGuideSearchPromise;
        globalGuideSearchPromise = (async function () {
            const seen = new Set(); globalGuideSearchIndex = [];
            const currentPageUrl = window.location.href;
            const currentPageTitle = document.querySelector(".group-hero h1")?.textContent?.replace(/\s+/g, " ").trim() || document.title || "Current Page";
            getCurrentPageGuideCards().forEach(function (card) { addGuideToIndex(extractGuideFromCard(card, currentPageUrl, currentPageTitle), seen); });
            buildStaticCatalogIndex(seen);
            globalGuideSearchIndex.sort(function (a, b) { return a.title.localeCompare(b.title, undefined, { sensitivity: "base" }); });
            globalGuideSearchReady = globalGuideSearchIndex.length > 0;
            saveSearchIndexCache();
            return globalGuideSearchIndex;
        })().catch(function (error) { globalGuideSearchReady = false; return globalGuideSearchIndex; }).finally(function () { globalGuideSearchPromise = null; });
        return globalGuideSearchPromise;
    }
    function scoreGuide(guide, query) {
        const q = normalizeSearchText(query); if (!q) return 0;
        const words = q.split(" ").filter(Boolean);
        const title = normalizeSearchText(guide.title);
        const group = normalizeSearchText(guide.group);
        const search = guide.search || "";
        let score = 0;
        if (title === q) score += 1000; else if (title.startsWith(q)) score += 700; else if (title.includes(q)) score += 500;
        if (group === q) score += 350; else if (group.includes(q)) score += 180;
        if (search.includes(q)) score += 120;
        words.forEach(word => { if (title.includes(word)) score += 90; if (group.includes(word)) score += 40; if (search.includes(word)) score += 20; });
        return score;
    }
    function searchGlobalGuides(query) {
        const normalized = normalizeSearchText(query); if (!normalized) return [];
        return globalGuideSearchIndex.map(guide => ({ guide, score: scoreGuide(guide, normalized) })).filter(item => item.score > 0).sort((a, b) => { if (b.score !== a.score) return b.score - a.score; return a.guide.title.localeCompare(b.guide.title); }).slice(0, 8).map(item => item.guide);
    }
    function highlightMatch(text, query) {
        const safe = escapeSearchHtml(text);
        const words = normalizeSearchText(query).split(" ").filter(Boolean).slice(0, 5);
        if (!words.length) return safe;
        let output = safe;
        words.forEach(word => {
            const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            try { output = output.replace(new RegExp(`(${escaped})`, "ig"), "<mark>$1</mark>"); } catch (_) {}
        });
        return output;
    }
    function renderSearchResults(query, results) {
        const ui = getSearchRoot(); if (!ui) return;
        if (!results.length) { showSearchEmpty(query); return; }
        const html = `<div class="global-search-results-header"><span>Guide results</span><b>${results.length}${globalGuideSearchIndex.length > results.length ? "+" : ""}</b></div><div class="global-search-results-list">${results.map((guide, index) => `<button class="global-search-result" type="button" role="option" data-search-index="${index}" data-guide-url="${escapeSearchHtml(guide.url)}"><span class="global-search-result-icon" aria-hidden="true"><i class="fa-solid fa-file-lines"></i></span><span class="global-search-result-copy"><strong>${highlightMatch(guide.title, query)}</strong><small>${escapeSearchHtml(guide.group)}</small></span><span class="global-search-result-arrow" aria-hidden="true">→</span></button>`).join("")}</div><div class="global-search-results-footer"><span><kbd>Enter</kbd> open first result</span><span><kbd>Esc</kbd> close</span></div>`;
        setSearchPanel(ui.panel, html, true);
        ui.panel.querySelectorAll(".global-search-result").forEach(button => {
            button.addEventListener("click", function () {
                const target = this.getAttribute("data-guide-url"); if (!target) return;
                const titleEl = this.querySelector(".global-search-result-copy strong"); const title = titleEl ? titleEl.textContent.trim() : "Untitled Guide";
                if (window.GuideStore) window.GuideStore.trackOpen(title, target);
                ui.panel.classList.remove("open"); ui.root.classList.remove("has-results"); window.location.href = target;
            });
        });
    }
    async function performGlobalHeaderSearch(value, openFirstOnEnter) {
        const query = String(value || "").trim(); const ui = getSearchRoot(); if (!ui) return [];
        if (!query) { ui.panel.classList.remove("open"); ui.root.classList.remove("has-results"); return []; }
        ui.root.classList.add("has-results");
        if (!globalGuideSearchReady) { if (!loadCachedSearchIndex()) { showSearchLoading(); await buildGlobalGuideSearchIndex(); } }
        const results = searchGlobalGuides(query); renderSearchResults(query, results);
        if (openFirstOnEnter && results[0]) { if (window.GuideStore) window.GuideStore.trackOpen(results[0].title, results[0].url); window.location.href = results[0].url; }
        return results;
    }
    function setupSearch() {
        const input = document.getElementById("globalSearch"); if (!input || input.dataset.v2SearchInitialized === "true") return;
        input.dataset.v2SearchInitialized = "true"; const ui = getSearchRoot(); if (!ui) return;
        input.setAttribute("aria-autocomplete", "list"); input.setAttribute("aria-controls", "globalSearchResults"); ui.panel.id = "globalSearchResults";
        let searchTimer = null;
        input.addEventListener("input", function () {
            clearTimeout(searchTimer); const value = this.value.trim();
            if (!value) { ui.panel.classList.remove("open"); ui.root.classList.remove("has-results"); return; }
            searchTimer = setTimeout(function () { performGlobalHeaderSearch(value, false); }, 120);
        });
        input.addEventListener("focus", function () { if (this.value.trim()) performGlobalHeaderSearch(this.value, false); });
        input.addEventListener("keydown", function (event) {
            if (event.key === "Escape") { event.preventDefault(); ui.panel.classList.remove("open"); ui.root.classList.remove("has-results"); this.blur(); return; }
            if (event.key !== "Enter") return; event.preventDefault(); performGlobalHeaderSearch(this.value, true);
        });
        document.addEventListener("click", function (event) { if (!ui.root.contains(event.target)) { ui.panel.classList.remove("open"); ui.root.classList.remove("has-results"); } });
        if (!loadCachedSearchIndex()) { buildGlobalGuideSearchIndex(); }
    }

    /* ------------------------------------------------------------
       12. User Profile Modal — VIEW ONLY
       ------------------------------------------------------------ */
    function deriveFirstLast(user) {
        if (!user) return { firstName: "", lastName: "" };

        const full = (user.name || user.displayName || user.fullName || "").trim();

        if (full) {
            const parts = full.split(/\s+/);
            if (parts.length === 1) {
                return { firstName: parts[0], lastName: "" };
            }
            return {
                firstName: parts.slice(0, -1).join(" "),
                lastName:  parts[parts.length - 1]
            };
        }

        return {
            firstName: (user.firstName || "").trim(),
            lastName:  (user.lastName  || "").trim()
        };
    }

    function setStaticText(id, value) {
        const el = document.getElementById(id);
        if (!el) return;
        const v = String(value || "").trim();
        if (v) {
            el.textContent = v;
            el.classList.remove("is-empty");
        } else {
            el.textContent = "—";
            el.classList.add("is-empty");
        }
    }

    function populateProfileView(user) {
        const { firstName, lastName } = deriveFirstLast(user);

        setStaticText("profileFirstName", firstName);
        setStaticText("profileLastName",  lastName);
        setStaticText("profileEmail",     user.email);
        setStaticText("profilePhone",     user.phone);
        setStaticText("profileTitle",     user.title);
        setStaticText("profileDepartment",user.department);
        setStaticText("profileLocation",  user.location || user.region);

        const currentQueue   = user.currentQueue   || user.queue || "";
        const primaryQueue   = user.primaryQueue   || "";
        const secondaryQueue = user.secondaryQueue || "";

        setStaticText("profileCurrentQueue",   currentQueue);
        setStaticText("profilePrimaryQueue",   primaryQueue);
        setStaticText("profileSecondaryQueue", secondaryQueue);

        const displayName = [firstName, lastName].filter(Boolean).join(" ")
                          || displayNameOf(user)
                          || "User";

        const nameEl = document.getElementById("profileModalName");
        if (nameEl) nameEl.textContent = displayName;

        const empBadge = document.getElementById("profileModalEmpId");
        if (empBadge) {
            empBadge.textContent = user.empId
                ? `EMP ${user.empId}`
                : (user.email || "EMP --");
        }

        const roleBadge = document.getElementById("profileModalRole");
        if (roleBadge) {
            const role = (user.role || "User").toString();
            roleBadge.textContent = role.charAt(0).toUpperCase() + role.slice(1);
            roleBadge.classList.toggle("is-admin", ADMIN_ROLES.includes(role.toLowerCase()));
        }
    }

    function openProfileModal(user) {
        const modal = document.getElementById("profileModal");
        if (!modal) return;

        const targetUser = user || getStoredUser();
        if (!targetUser) return;

        populateProfileView(targetUser);

        modal.hidden = false;
        document.body.classList.add("profile-modal-open");

        setTimeout(() => {
            const closeBtn = modal.querySelector(".profile-modal-close");
            if (closeBtn) closeBtn.focus();
        }, 80);
    }

    function closeProfileModal() {
        const modal = document.getElementById("profileModal");
        if (!modal) return;
        modal.hidden = true;
        document.body.classList.remove("profile-modal-open");
    }

    function setupProfileModal() {
        const modal = document.getElementById("profileModal");
        if (!modal) return;

        modal.querySelectorAll("[data-profile-close]").forEach(el => {
            el.addEventListener("click", closeProfileModal);
        });

        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !modal.hidden) closeProfileModal();
        });

        const userBlock = document.getElementById("settingsUserBlock");
        if (userBlock) {
            userBlock.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const menu = document.getElementById("settingsMenu");
                if (menu) menu.classList.remove("open");
                const btn = document.getElementById("settingsBtn");
                if (btn) btn.setAttribute("aria-expanded", "false");
                openProfileModal();
            });
            userBlock.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openProfileModal();
                }
            });
        }

        window.BDProfileModal = {
            open: openProfileModal,
            close: closeProfileModal,
            view: function (user) { openProfileModal(user); }
        };
    }

    /* ------------------------------------------------------------
       12b. Forced Password Change Modal
       ------------------------------------------------------------ */
    function setupPasswordChangeModal() {
        const modal = document.getElementById("passwordChangeModal");
        if (!modal) return;

        const form       = document.getElementById("passwordChangeForm");
        const newIn      = document.getElementById("passwordChangeNew");
        const confirmIn  = document.getElementById("passwordChangeConfirm");
        const errorEl    = document.getElementById("passwordChangeError");
        const submit     = document.getElementById("passwordChangeSubmit");
        const signOutBtn = document.getElementById("passwordChangeSignOut");
        const hintList   = document.getElementById("passwordChangeHints");

        const MIN_LENGTH    = 6;
        const TEMP_PASSWORD = "fedex1";

        let currentUser = null;

        function setError(msg) {
            if (errorEl) errorEl.textContent = msg || "";
        }

        function updateHint(rule, valid, touched) {
            if (!hintList) return;
            const li = hintList.querySelector(`[data-rule="${rule}"]`);
            if (!li) return;
            li.classList.toggle("valid",   Boolean(valid && touched));
            li.classList.toggle("invalid", Boolean(!valid && touched));
        }

        function checkRules() {
            const pw      = newIn ? newIn.value : "";
            const confirm = confirmIn ? confirmIn.value : "";

            const lengthOk  = pw.length >= MIN_LENGTH;
            const matchOk   = pw.length > 0 && pw === confirm;
            const tempPw    = (currentUser && currentUser.tempPassword) || TEMP_PASSWORD;
            const notTempOk = pw.length > 0 && pw.toLowerCase() !== String(tempPw).toLowerCase();

            updateHint("length",   lengthOk,  pw.length > 0);
            updateHint("match",    matchOk,   confirm.length > 0);
            updateHint("not-temp", notTempOk, pw.length > 0);

            return lengthOk && matchOk && notTempOk;
        }

        function resetForm() {
            if (form) form.reset();
            setError("");
            if (hintList) {
                hintList.querySelectorAll("li").forEach(li => {
                    li.classList.remove("valid", "invalid");
                });
            }
            modal.querySelectorAll(".password-change-toggle").forEach(btn => {
                const input = document.getElementById(btn.dataset.toggleFor);
                if (input) input.type = "password";
                btn.textContent = "Show";
                btn.setAttribute("aria-label", "Show password");
            });
            if (submit) {
                submit.disabled = false;
                submit.classList.remove("loading");
            }
        }

        function open(user) {
            currentUser = user || getStoredUser();
            if (!currentUser) return;
            if (modal.hidden) {
                resetForm();
                modal.hidden = false;
            }
            setTimeout(() => newIn && newIn.focus(), 80);
        }

        function close() {
            modal.hidden = true;
            resetForm();
        }

        window.bdPasswordChangeModal = { open, close };

        // password visibility toggles
        modal.querySelectorAll(".password-change-toggle").forEach(btn => {
            btn.addEventListener("click", function () {
                const input = document.getElementById(this.dataset.toggleFor);
                if (!input) return;
                const showing = input.type === "text";
                input.type = showing ? "password" : "text";
                this.textContent = showing ? "Show" : "Hide";
                this.setAttribute("aria-label", showing ? "Show password" : "Hide password");
            });
        });

        // live validation
        if (newIn)     newIn.addEventListener("input",     () => { setError(""); checkRules(); });
        if (confirmIn) confirmIn.addEventListener("input", () => { setError(""); checkRules(); });

        // sign out
        if (signOutBtn) {
            signOutBtn.addEventListener("click", async function () {
                try {
                    if (window.firebase && firebase.auth) await firebase.auth().signOut();
                } catch (e) { /* ignore */ }
                clearAdminSession();
                clearStoredUser();
                close();
                if (window.bdUserLoginGate) window.bdUserLoginGate.open();
            });
        }

        // submit — update password + clear flag
        if (form) {
            form.addEventListener("submit", async function (e) {
                e.preventDefault();
                setError("");

                if (!checkRules()) {
                    setError("Please satisfy all password requirements.");
                    return;
                }

                const newPassword = newIn.value;

                if (submit) { submit.disabled = true; submit.classList.add("loading"); }

                try {
                    const authUser = firebase.auth().currentUser;
                    if (!authUser) throw new Error("not-signed-in");

                    await authUser.updatePassword(newPassword);

                    // Clear the Firestore flag so future logins skip this modal.
                    const db = firestore();
                    if (db && currentUser && currentUser._source && currentUser.id) {
                        try {
                            await db.collection(currentUser._source)
                                    .doc(currentUser.id)
                                    .update({ 
                                        mustChangePassword: false,
                                        forcePasswordChange: false 
                                    });
                        } catch (err) {
                            console.warn("[header.js] could not clear password flags:", err);
                        }
                    }

                    currentUser.mustChangePassword = false;
                    persistUser(currentUser);

                    close();

                    if (typeof window.bdToolsUserReady === "function") {
                        window.bdToolsUserReady();
                    } else {
                        window.dispatchEvent(new Event("bdtools:user-ready"));
                    }
                } catch (err) {
                    console.error("[header.js] password change failed:", err);

                    let msg = "Could not update password. Please try again.";
                    const code = err && err.code;

                    if (code === "auth/weak-password") {
                        msg = "Password is too weak. Use at least 6 characters.";
                    } else if (code === "auth/requires-recent-login") {
                        msg = "Your session expired. Signing you out…";
                        setTimeout(async () => {
                            try { await firebase.auth().signOut(); } catch (_) {}
                            clearStoredUser();
                            close();
                            if (window.bdUserLoginGate) window.bdUserLoginGate.open();
                        }, 1600);
                    } else if (code === "auth/network-request-failed") {
                        msg = "Network error. Check your connection.";
                    } else if (code === "auth/too-many-requests") {
                        msg = "Too many attempts. Please try again in a few minutes.";
                    } else if (err && err.message === "not-signed-in") {
                        msg = "You are not signed in. Please sign in again.";
                    }

                    setError(msg);

                    if (submit) {
                        submit.disabled = false;
                        submit.classList.remove("loading");
                    }
                }
            });
        }

        // Block Escape from closing the modal (capture-phase so no other handler wins).
        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && !modal.hidden) {
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        }, true);
    }

    /* ------------------------------------------------------------
       13. Initialize
       ------------------------------------------------------------ */
    function start() {
        if (start._done) return;
        start._done = true;

        setupUserLogin();
        setupPasswordChangeModal();
        setupAuthListener();
        setupTheme();
        setupSettings();
        setupNavDropdowns();
        setupNavigation();
        setupSearch();
        setupSharedNotifications();
        setupProfileModal();
        setupCrossTabSignOut();
    }

    function whenHeaderReady(fn, tries) {
        tries = tries || 0;
        const ready =
            document.querySelector(".brand-nav .nav-item") &&
            document.getElementById("directoryBtn") &&
            document.getElementById("toolsBtn") &&
            document.getElementById("settingsBtn") &&
            document.getElementById("sharedNotificationBtn");

        if (ready) return fn();
        if (tries > 100) return;
        setTimeout(function () { whenHeaderReady(fn, tries + 1); }, 100);
    }

    whenHeaderReady(start);
})();
