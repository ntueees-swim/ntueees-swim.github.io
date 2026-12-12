const GOOGLE_CLIENT_ID = "248277490961-3ndv3e37se5i5s92tnrt7dg90d0jj2ih.apps.googleusercontent.com";
const APP_SESSION_STORAGE_KEY = "swim_session_token";
const APP_SESSION_EXP_KEY = "swim_session_expires_at";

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
    updateUIState(false);
    location.reload();
}
