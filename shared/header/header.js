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
    const HELP_IDS_KEY = "dss_help_ids";
    const HELP_SEEN_KEY = "dss_help_seen";

    const LOGGED_USER_KEY  = "bd_logged_in_user";
    const DISPLAY_NAME_KEY = "bd_display_name";

    // Cross-tab sign-out channel (only used to sync admin state now;
    // Firebase Auth handles user session sync natively)
    const SIGNOUT_BROADCAST_KEY = "bd_signout_broadcast";
    const AUTH_CHANNEL_NAME     = "bdtools:auth";

    const USER_LOOKUP_COLLECTIONS = [
        { name: "employees",      fields: ["uid", "email"] },
        { name: "users",          fields: ["uid", "email"] },
        { name: "approved_users", fields: ["uid", "email"] }
    ];

    const ADMIN_ROLES = ["admin", "manager", "administrator"];

    /* Direct nav destinations (non-dropdown buttons) */
    const NAV_DEST = {
        home:  "index.html",
        links: "links.html",
        about: "about-dss.html"
    };

    /* Pages that should light up a dropdown toggle button */
    const DROPDOWN_PAGES = {
        "legacy-case-directory.html": "directoryBtn",
        "shine-case-directory.html":  "directoryBtn",
        "employee-directory.html":    "directoryBtn",
        "ebs-response-template.html": "toolsBtn",
        "fbc-comments-guide.html":    "toolsBtn"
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
       8b. Nav dropdowns (Directory + Tools)
       ------------------------------------------------------------ */
    function setupNavDropdowns() {
        const wrappers = Array.from(document.querySelectorAll(".nav-dropdown-wrapper"));
        if (!wrappers.length) return;

        function closeAll(exceptWrapper) {
            wrappers.forEach(w => {
                if (w === exceptWrapper) return;
                const btn  = w.querySelector(".nav-item.has-dropdown");
                const menu = w.querySelector(".dropdown-panel");
                if (btn)  { btn.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); }
                if (menu) menu.classList.remove("open");
            });
        }

        wrappers.forEach(wrapper => {
            const button = wrapper.querySelector(".nav-item.has-dropdown");
            const menu   = wrapper.querySelector(".dropdown-panel");
            if (!button || !menu) return;

            button.addEventListener("click", e => {
                e.preventDefault();
                e.stopPropagation();

                const settingsMenu = document.getElementById("settingsMenu");
                if (settingsMenu) settingsMenu.classList.remove("open");

                closeAll(wrapper);

                const open = menu.classList.toggle("open");
                button.classList.toggle("open", open);
                button.setAttribute("aria-expanded", String(open));
            });

            menu.querySelectorAll("a").forEach(link => {
                link.addEventListener("click", () => {
                    menu.classList.remove("open");
                    button.classList.remove("open");
                    button.setAttribute("aria-expanded", "false");
                });
            });
        });

        document.addEventListener("click", e => {
            if (!e.target.closest(".nav-dropdown-wrapper")) {
                closeAll(null);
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
    function getHelpIds() {
        try {
            const arr = JSON.parse(localStorage.getItem(HELP_IDS_KEY)) || [];
            return Array.isArray(arr) ? arr.filter(Boolean) : [];
        } catch (_) { return []; }
    }
    function getSeenHelp() {
        try { return JSON.parse(localStorage.getItem(HELP_SEEN_KEY)) || {}; } catch (_) { return {}; }
    }
    function setSeenHelp(map) {
        try { localStorage.setItem(HELP_SEEN_KEY, JSON.stringify(map)); } catch (_) {}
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
       11. Global Search
       ------------------------------------------------------------ */
    function setupSearch() {
        const input = document.getElementById("globalSearch");
        if (!input || input.dataset.v2SearchInitialized === "true") return;
        input.dataset.v2SearchInitialized = "true";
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

                    // Clear BOTH flags so it works forever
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
