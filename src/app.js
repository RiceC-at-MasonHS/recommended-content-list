if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('../service-worker.js')
        .then(() => console.log('Service Worker registered successfully.'))
        .catch((error) => console.error('Service Worker registration failed:', error));
}

// --- Install prompt ---

let deferredPrompt;
const installButton = document.getElementById('installButton');

window.addEventListener('beforeinstallprompt', (e) => {
    console.log('beforeinstallprompt fired');
    e.preventDefault();
    deferredPrompt = e;
    if (installButton) {
        installButton.textContent = 'Install RecList';
        installButton.style.display = 'inline-block';
        installButton.setAttribute('aria-hidden', 'false');
        installButton.onclick = async () => {
            installButton.style.display = 'none';
            try {
                deferredPrompt.prompt();
                const choice = await deferredPrompt.userChoice;
                console.log('User response to the install prompt:', choice);
            } catch (err) {
                console.warn('Error prompting install:', err);
            }
            deferredPrompt = null;
        };
    }
});

window.addEventListener('appinstalled', () => {
    console.log('PWA was installed.');
    if (installButton) installButton.style.display = 'none';
});

setTimeout(() => {
    if (deferredPrompt) return;
    if (navigator.standalone || window.matchMedia('(display-mode: standalone)').matches) return;
    if (installButton) {
        installButton.style.display = 'inline-block';
        installButton.setAttribute('aria-hidden', 'false');
        installButton.textContent = 'Install (or use Chrome menu → Add to Home screen)';
        installButton.onclick = () => {
            if (deferredPrompt) {
                deferredPrompt.prompt();
            } else {
                alert('To install RecList: open Chrome menu (⋮) and choose "Add to Home screen".');
            }
        };
    }
    console.log('Showing fallback install/help UI');
}, 2500);

// --- Config ---

let _appsScriptUrl;

async function getAppsScriptUrl() {
    if (_appsScriptUrl !== undefined) return _appsScriptUrl;
    try {
        const m = await fetch('../manifest.json').then(r => r.json());
        const url = m.appsScriptUrl || null;
        _appsScriptUrl = (url && url !== '__APPS_SCRIPT_WEB_APP_URL__') ? url : null;
    } catch (e) {
        _appsScriptUrl = null;
    }
    return _appsScriptUrl;
}

// --- Tag preferences (localStorage, device-only, no server) ---

const PREFS_KEY = 'rcl_followed_tags';

function getFollowedTags() {
    try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || []; }
    catch (e) { return []; }
}

function setFollowedTags(tags) {
    localStorage.setItem(PREFS_KEY, JSON.stringify(tags));
}

// --- Rendering ---

function escHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

let contentItems = [];

function renderList() {
    const listEl = document.getElementById('contentList');
    if (!listEl) return;
    const followedTags = getFollowedTags();

    const filtered = followedTags.length > 0
        ? contentItems.filter(item => {
            const itemTags = (item.tags || '').split(',').map(t => t.trim()).filter(Boolean);
            return itemTags.some(t => followedTags.includes(t));
          })
        : contentItems;

    if (filtered.length === 0) {
        listEl.innerHTML = followedTags.length > 0
            ? '<p class="empty-state">No posts match your followed tags. <button class="link-btn" id="clearFiltersBtn">Clear filters</button></p>'
            : '<p class="empty-state">No content posted yet.</p>';
        const clearBtn = document.getElementById('clearFiltersBtn');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                setFollowedTags([]);
                // Uncheck all chips
                document.querySelectorAll('#tagFilters .chip').forEach(c => c.classList.remove('active'));
                renderList();
            });
        }
        return;
    }

    listEl.innerHTML = filtered.map(item => {
        const tags    = (item.tags || '').split(',').map(t => t.trim()).filter(Boolean);
        const tagHtml = tags.map(t => `<span class="tag-pill">${escHtml(t)}</span>`).join('');
        const date    = item.timestamp ? new Date(item.timestamp).toLocaleDateString() : '';
        const title   = item.title || item.url || 'Untitled';
        const linkOpen = item.url
            ? `<a href="${escHtml(item.url)}" target="_blank" rel="noopener noreferrer">`
            : '<span>';
        const linkClose = item.url ? '</a>' : '</span>';
        return `<div class="content-card">
            <p class="card-title">${linkOpen}${escHtml(title)}${linkClose}</p>
            ${item.text ? `<p class="card-text">${escHtml(item.text)}</p>` : ''}
            <div class="card-meta">
                ${date ? `<span class="card-date">${date}</span>` : ''}
                <span class="card-tags">${tagHtml}</span>
            </div>
        </div>`;
    }).join('');
}

function renderTagFilters(allowedTags) {
    const filtersEl = document.getElementById('tagFilters');
    if (!filtersEl) return;
    const followed = new Set(getFollowedTags());
    filtersEl.innerHTML = '';

    allowedTags.forEach(tag => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip' + (followed.has(tag) ? ' active' : '');
        btn.textContent = tag;
        btn.addEventListener('click', () => {
            const current = getFollowedTags();
            const idx = current.indexOf(tag);
            if (idx !== -1) { current.splice(idx, 1); btn.classList.remove('active'); }
            else             { current.push(tag);      btn.classList.add('active'); }
            setFollowedTags(current);
            renderList();
        });
        filtersEl.appendChild(btn);
    });
}

// --- Data loading ---

async function loadContent() {
    const listEl = document.getElementById('contentList');
    const appsScriptUrl = await getAppsScriptUrl();

    if (!appsScriptUrl) {
        if (listEl) listEl.innerHTML = '<p class="empty-state">App not configured yet.</p>';
        return;
    }

    const tagsUrl = new URL(appsScriptUrl);
    tagsUrl.searchParams.set('getTags', '1');

    const listUrl = new URL(appsScriptUrl);
    listUrl.searchParams.set('status', 'published');

    try {
        const [tagsResp, listResp] = await Promise.all([
            fetch(tagsUrl.toString()),
            fetch(listUrl.toString(), { credentials: 'include' })
        ]);

        let allowedTags = [];
        if (tagsResp.ok) {
            const td = await tagsResp.json();
            allowedTags = td.allowedTags || [];
        }

        if (listResp.ok) {
            contentItems = await listResp.json();
            contentItems.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        }

        renderTagFilters(allowedTags);
        renderList();
    } catch (e) {
        if (listEl) listEl.innerHTML = '<p class="empty-state">Could not load content. Check your connection.</p>';
    }
}

// --- Admin badge ---

async function checkAdmin() {
    try {
        const appsScriptUrl = await getAppsScriptUrl();
        if (!appsScriptUrl) return;
        const whoamiUrl = new URL(appsScriptUrl);
        whoamiUrl.searchParams.set('whoami', '1');
        const resp = await fetch(whoamiUrl.toString(), { credentials: 'include' });
        if (!resp.ok) return;
        const data = await resp.json();
        const badge     = document.getElementById('adminBadge');
        const emailSpan = document.getElementById('adminEmail');
        if (data && data.email) {
            if (emailSpan) emailSpan.textContent = data.email + (data.isTeacher ? ' (teacher)' : '');
            if (badge) badge.style.display = 'block';
        }
    } catch (err) {
        console.warn('whoami check error', err);
    }
}

checkAdmin();
loadContent();
