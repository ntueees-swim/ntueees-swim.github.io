const GOOGLE_CLIENT_ID = "248277490961-3ndv3e37se5i5s92tnrt7dg90d0jj2ih.apps.googleusercontent.com";
const APP_SESSION_STORAGE_KEY = "swim_session_token";
const APP_SESSION_EXP_KEY = "swim_session_expires_at";
const USER_ROLE_HINT_KEY = "swim_user_role_hint";
const USER_SESSION_CACHE_PREFIXES = [
    "swim_checkin_swr_v1:",
    "swim_checkin_roster_swr_v1:",
    "swim_my_30d_v2:",
    "swim_my_swimmers_v1:",
    "swim_duty_swap_ctx_v1:"
];

function hashSwrScope(scopeSource) {
    const normalized = String(scopeSource || "").trim().toLowerCase();
    let hash = 0x811c9dc5;
    for (let i = 0; i < normalized.length; i++) {
        hash ^= normalized.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
}

function clearAllUserSessionCaches() {
    try {
        if (typeof sessionStorage === "undefined" || !sessionStorage) return;
        const keysToRemove = [];
        for (let i = 0; i < sessionStorage.length; i++) {
            const k = sessionStorage.key(i);
            if (k && USER_SESSION_CACHE_PREFIXES.some(function (prefix) { return k.startsWith(prefix); })) {
                keysToRemove.push(k);
            }
        }
        keysToRemove.forEach(function (k) {
            sessionStorage.removeItem(k);
        });
    } catch (_) {
        // Ignore storage cleanup errors
    }
}

function handleCredentialResponse(response) {
    if (response.credential) {
        const payload = decodeJwtResponse(response.credential);
        if (!payload || !payload.email) return;
        localStorage.setItem('google_credential', response.credential);
        localStorage.setItem('user_profile', JSON.stringify({
            name: payload.name || payload.email,
            picture: payload.picture || '',
            email: payload.email
        }));
        updateUIState(true);

        if (typeof window.onLoginSuccess === 'function') {
            window.onLoginSuccess();
        }
    }
}

function decodeBase64UrlJson(base64Url) {
    const base64 = String(base64Url || '').replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (base64.length % 4)) % 4;
    const jsonPayload = decodeURIComponent(
        window.atob(base64 + '='.repeat(padLen))
            .split('')
            .map(function (c) {
                return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
            })
            .join('')
    );
    return JSON.parse(jsonPayload);
}

function decodeJwtResponse(token) {
    try {
        const parts = String(token || '').split('.');
        if (parts.length < 2) return null;
        return decodeBase64UrlJson(parts[1]);
    } catch (e) {
        return null;
    }
}

function isAppSessionValid(appToken) {
    try {
        const parts = String(appToken || '').trim().split('.');
        if (parts.length !== 3 || parts[0] !== 'st1') return false;
        const claims = decodeBase64UrlJson(parts[1]);
        if (!claims || !claims.email || !claims.exp) return false;
        return Date.now() < claims.exp - 30000;
    } catch (e) {
        return false;
    }
}

function isTokenExpired(token) {
    try {
        const payload = decodeJwtResponse(token);
        if (!payload || !payload.exp) return true;
        return Date.now() >= payload.exp * 1000;
    } catch (e) {
        return true;
    }
}

function checkLoginStatus() {
    const appToken = localStorage.getItem(APP_SESSION_STORAGE_KEY);
    const hasValidAppSession = Boolean(appToken && isAppSessionValid(appToken));

    if (!hasValidAppSession && appToken) {
        localStorage.removeItem(APP_SESSION_STORAGE_KEY);
        localStorage.removeItem(APP_SESSION_EXP_KEY);
    }

    let credential = localStorage.getItem('google_credential');
    if (credential && isTokenExpired(credential)) {
        localStorage.removeItem('google_credential');
        credential = null;
        if (!hasValidAppSession) {
            localStorage.removeItem('user_profile');
        }
    }

    if (typeof window.initPage === 'function') {
        window.initPage();
    }

    if (hasValidAppSession || credential) {
        updateUIState(true);
    } else {
        updateUIState(false);
    }
}

function updateUIState(isLoggedIn) {
    const googleSignInBtn = document.getElementById('googleSignInBtn');
    const userProfile = document.getElementById('userProfile');
    const userName = document.getElementById('userName');
    const userAvatar = document.getElementById('userAvatar');
    const contentWrapper = document.getElementById('contentWrapper');
    const loginHero = document.getElementById('loginHero');

    if (isLoggedIn) {
        if (googleSignInBtn) googleSignInBtn.style.display = 'none';
        if (userProfile) userProfile.classList.remove('d-none');

        const profile = JSON.parse(localStorage.getItem('user_profile') || '{}');
        if (userAvatar && profile.picture) userAvatar.src = profile.picture;
        if (userName && (profile.name || profile.email)) {
            userName.textContent = profile.name || profile.email;
        }

        if (contentWrapper) contentWrapper.classList.remove('d-none');
        if (loginHero) loginHero.classList.add('d-none');
    } else {
        if (googleSignInBtn) googleSignInBtn.style.display = 'block';
        if (userProfile) userProfile.classList.add('d-none');
    }
    syncManageDropupRoleVisibility(isLoggedIn);
}

function getActiveAuthToken() {
    const appToken = localStorage.getItem(APP_SESSION_STORAGE_KEY);
    if (appToken && isAppSessionValid(appToken)) {
        return appToken;
    }
    const credential = localStorage.getItem('google_credential');
    if (credential && !isTokenExpired(credential)) {
        return credential;
    }
    return '';
}

function upgradeAppSessionToken(newToken, expiresAt) {
    if (!newToken || typeof newToken !== 'string' || !newToken.startsWith('st1.')) return;
    localStorage.setItem(APP_SESSION_STORAGE_KEY, newToken);
    if (typeof expiresAt === 'number' && expiresAt > Date.now()) {
        localStorage.setItem(APP_SESSION_EXP_KEY, String(expiresAt));
    }
}

function signOut() {
    if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
        google.accounts.id.disableAutoSelect();
    }
    localStorage.removeItem(APP_SESSION_STORAGE_KEY);
    localStorage.removeItem(APP_SESSION_EXP_KEY);
    localStorage.removeItem('google_credential');
    localStorage.removeItem('user_profile');
    localStorage.removeItem(USER_ROLE_HINT_KEY);
    clearAllUserSessionCaches();
    updateUIState(false);
    location.reload();
}

const COLOR_SCHEME_STORAGE_KEY = 'color-scheme';

function readStoredColorScheme() {
    try {
        const val = localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
        if (val === 'light' || val === 'dark') return val;
    } catch (_) {
        // Ignore storage errors
    }
    return 'system';
}

function getSystemDarkPreference() {
    try {
        return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (_) {
        return false;
    }
}

function applyColorSchemePreference(pref, persist) {
    const resolved = pref === 'light' || pref === 'dark' ? pref : 'system';
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
        meta.setAttribute('content', resolved === 'system' ? 'light dark' : resolved);
    }
    if (resolved === 'light' || resolved === 'dark') {
        document.documentElement.dataset.theme = resolved;
    } else {
        delete document.documentElement.dataset.theme;
    }

    if (persist !== false) {
        try {
            if (resolved === 'light' || resolved === 'dark') {
                localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, resolved);
            } else {
                localStorage.removeItem(COLOR_SCHEME_STORAGE_KEY);
            }
        } catch (_) {
            // Ignore storage errors
        }
    }
    syncAvatarThemeMenuUI(resolved);
}

function syncAvatarThemeMenuUI(pref) {
    const resolved = pref || readStoredColorScheme();
    const buttons = document.querySelectorAll('[data-theme-opt]');
    buttons.forEach(function (btn) {
        const isAct = btn.getAttribute('data-theme-opt') === resolved;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-pressed', String(isAct));
    });
    const hint = document.getElementById('themeMenuHint');
    if (hint) {
        if (resolved === 'light') {
            hint.textContent = '淺色';
        } else if (resolved === 'dark') {
            hint.textContent = '深色';
        } else {
            hint.textContent = getSystemDarkPreference() ? '系統 (深)' : '系統 (淺)';
        }
    }
}

function syncManageDropupRoleVisibility(isLoggedInHint) {
    const adminLink = document.getElementById('manageAdminConsoleLink');
    const auditLink = document.getElementById('manageAuditSheetLink');
    if (!adminLink && !auditLink) return;
    const hasToken = Boolean(typeof isLoggedInHint === 'boolean' ? isLoggedInHint : getActiveAuthToken());
    if (!hasToken) {
        if (adminLink) adminLink.hidden = true;
        if (auditLink) auditLink.hidden = true;
        return;
    }
    try {
        const profile = JSON.parse(localStorage.getItem('user_profile') || '{}');
        const hint = JSON.parse(localStorage.getItem(USER_ROLE_HINT_KEY) || 'null');
        const profileEmail = String(profile.email || '').trim().toLowerCase();
        const hintEmail = String((hint && hint.email) || '').trim().toLowerCase();
        const role = hint && hint.role;
        if (profileEmail && hintEmail === profileEmail && (role === 'admin' || role === 'auditor')) {
            if (adminLink) {
                adminLink.textContent = role === 'auditor' ? '簽到稽核員專區' : '管理人員專區';
                adminLink.hidden = false;
            }
            if (auditLink) auditLink.hidden = false;
            return;
        }
    } catch (_) {
        // Ignore storage errors
    }
    if (adminLink) adminLink.hidden = true;
    if (auditLink) auditLink.hidden = true;
}

function initManageDropupMenu() {
    const wrap = document.getElementById('manageTabWrap');
    const triggerBtn = document.getElementById('manageTabBtn');
    const menu = document.getElementById('manageDropupMenu');
    if (!wrap || !triggerBtn || !menu || triggerBtn.dataset.manageBound === '1') {
        syncManageDropupRoleVisibility();
        return;
    }
    triggerBtn.dataset.manageBound = '1';

    function closeMenu(restoreFocus) {
        menu.hidden = true;
        triggerBtn.setAttribute('aria-expanded', 'false');
        if (restoreFocus) triggerBtn.focus();
    }

    triggerBtn.addEventListener('click', function () {
        const willOpen = menu.hidden;
        menu.hidden = !willOpen;
        triggerBtn.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', function (e) {
        if (!menu.hidden && !wrap.contains(e.target)) {
            closeMenu(false);
        }
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !menu.hidden) {
            closeMenu(true);
        }
    });

    menu.addEventListener('click', function (e) {
        if (e.target.closest('a, button')) {
            closeMenu(false);
        }
    });

    syncManageDropupRoleVisibility();
}

function initAvatarThemeMenu() {
    applyColorSchemePreference(readStoredColorScheme(), false);
    const buttons = document.querySelectorAll('[data-theme-opt]');
    buttons.forEach(function (btn) {
        if (btn.dataset.themeBound === '1') return;
        btn.dataset.themeBound = '1';
        btn.addEventListener('click', function () {
            const nextPref = btn.getAttribute('data-theme-opt') || 'system';
            applyColorSchemePreference(nextPref, true);
        });
    });
    initManageDropupMenu();
}

if (!window.__swimThemeListenersBound) {
    window.__swimThemeListenersBound = true;
    window.addEventListener('storage', function (e) {
        if (e.key !== null && e.key !== COLOR_SCHEME_STORAGE_KEY) return;
        applyColorSchemePreference(readStoredColorScheme(), false);
    });
    if (window.matchMedia) {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        if (typeof mq.addEventListener === 'function') {
            mq.addEventListener('change', function () {
                syncAvatarThemeMenuUI(readStoredColorScheme());
            });
        }
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAvatarThemeMenu);
} else {
    initAvatarThemeMenu();
}
