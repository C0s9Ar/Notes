// Notes page: read, filter, add, edit and delete notes

const els = {
    userInfo: document.getElementById('userInfo'),
    composer: document.getElementById('composer'),
    guestBanner: document.getElementById('guestBanner'),
    title: document.getElementById('noteTitle'),
    text: document.getElementById('noteText'),
    counter: document.getElementById('charCounter'),
    addBtn: document.getElementById('addBtn'),
    author: document.getElementById('authorFilter'),
    startDate: document.getElementById('startDate'),
    endDate: document.getElementById('endDate'),
    resetBtn: document.getElementById('resetFilters'),
    list: document.getElementById('notes'),
    count: document.getElementById('notesCount'),
};

let notes = [];          // as the server returns them, oldest first
let currentUser = null;  // { login, isAdmin } when logged in
let editingId = null;    // the note being edited, if any
let justAddedId = null;  // the note to animate in

// ---------- Helpers ----------

// Escape user content before putting it into HTML (protects from stored XSS)
function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function initial(name) {
    return escapeHtml(Array.from(name || '?')[0].toUpperCase());
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

// "10 September 2024, 14:35" in the reader's time zone. Notes from older versions only have a date.
function formatNoteDate(note) {
    if (note.created_at) {
        const date = new Date(note.created_at);
        return `${dateFormat.format(date)}, ${timeFormat.format(date)}`;
    }
    const [year, month, day] = note.date.split('-').map(Number);
    return dateFormat.format(new Date(year, month - 1, day));
}

// The note's day in the reader's time zone as YYYY-MM-DD, the format of the date inputs
function noteDay(note) {
    if (!note.created_at)
        return note.date;
    const date = new Date(note.created_at);
    const pad = (number) => String(number).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
const ICON_DELETE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>';

function shake(element) {
    element.classList.remove('shake');
    void element.offsetWidth; // restarts the animation
    element.classList.add('shake');
}

// ---------- Session ----------

function getAccessToken() {
    return localStorage.getItem('accessToken');
}

function clearTokens() {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
}

// Login and admin flag from the access token payload
function readUserFromToken(token) {
    try {
        const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const json = new TextDecoder().decode(Uint8Array.from(atob(payload), (char) => char.charCodeAt(0)));
        const data = JSON.parse(json);
        return { login: data.sub, isAdmin: Boolean(data.is_admin) };
    } catch (error) {
        return null;
    }
}

// Gets a new pair of tokens. Resolves to true on success; an expired session is cleared.
async function refreshTokens() {
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken)
        return false;
    try {
        const response = await fetch('/token/refresh', {
            method: 'POST',
            headers: { Authorization: `Bearer ${refreshToken}` },
        });
        if (!response.ok) {
            clearTokens();
            return false;
        }
        const data = await response.json();
        localStorage.setItem('accessToken', data.access_token);
        localStorage.setItem('refreshToken', data.refresh_token);
        return true;
    } catch (error) {
        console.error('Token refresh failed:', error);
        return false;
    }
}

// Sends a request with the access token; on 401 refreshes the tokens once and retries
async function authFetch(url, options = {}) {
    const send = () => fetch(url, {
        ...options,
        headers: { ...(options.headers || {}), Authorization: `Bearer ${getAccessToken()}` },
    });
    let response = await send();
    if (response.status === 401 && (await refreshTokens()))
        response = await send();
    if (response.status === 401) { // the session is over
        clearTokens();
        window.location.href = '/loginPage';
    }
    return response;
}

// ---------- Rendering ----------

function renderHeader() {
    if (currentUser) {
        const login = escapeHtml(currentUser.login);
        els.userInfo.innerHTML = `
            <span class="user-name" title="${login}">
                <span class="avatar">${initial(currentUser.login)}</span>
                <span class="name">${login}</span>
                ${currentUser.isAdmin ? '<span class="badge">admin</span>' : ''}
            </span>
            <button class="btn btn-ghost" id="logoutBtn" type="button">Log out</button>`;
        document.getElementById('logoutBtn').addEventListener('click', () => {
            clearTokens();
            window.location.href = '/';
        });
    } else {
        els.userInfo.innerHTML = `
            <a class="btn btn-ghost" href="/loginPage">Log in</a>
            <a class="btn btn-primary" href="/signupPage">Sign up</a>`;
    }
    els.composer.hidden = !currentUser;
    els.guestBanner.hidden = Boolean(currentUser);
}

function canEdit(note) {
    return Boolean(currentUser) && (currentUser.isAdmin || note.author === currentUser.login);
}

// Notes that pass the filter, newest first
function visibleNotes() {
    const author = els.author.value;
    const from = els.startDate.value;
    const to = els.endDate.value;
    return notes
        .filter((note) => (!author || note.author === author)
            && (!from || noteDay(note) >= from)
            && (!to || noteDay(note) <= to))
        .reverse();
}

function noteHTML(note) {
    const id = escapeHtml(note.id);
    const editing = note.id === editingId;

    const showActions = canEdit(note) && !editing;
    const actions = showActions ? `
        <div class="note-actions">
            <button class="btn btn-ghost btn-small" type="button" data-action="edit" data-id="${id}" title="Edit">${ICON_EDIT}<span class="btn-label">Edit</span></button>
            <button class="btn btn-ghost btn-small btn-danger" type="button" data-action="delete" data-id="${id}" title="Delete">${ICON_DELETE}<span class="btn-label">Delete</span></button>
        </div>` : '';

    // Only the text can be edited: the title stays as it was written
    let body = '';
    if (editing) {
        body = `
        <div class="note-edit">
            <textarea class="input" maxlength="400" rows="4" aria-label="Note text">${escapeHtml(note.text)}</textarea>
            <div class="note-edit-actions">
                <button class="btn btn-ghost btn-small" type="button" data-action="cancel" data-id="${id}">Cancel</button>
                <button class="btn btn-primary btn-small" type="button" data-action="save" data-id="${id}">Save</button>
            </div>
        </div>`;
    } else if (note.text) {
        body = `<p class="note-text">${escapeHtml(note.text)}</p>`;
    }

    return `
    <article class="card note${showActions ? ' has-actions' : ''}${note.id === justAddedId ? ' appear' : ''}" data-note-id="${id}">
        <div class="note-head">
            <div class="note-heading">
                <h3 class="note-title">${escapeHtml(note.title)}</h3>
                <div class="note-meta">
                    <span class="note-author" title="${escapeHtml(note.author)}">
                        <span class="avatar avatar-small">${initial(note.author)}</span>
                        <span class="name">${escapeHtml(note.author)}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <time datetime="${escapeHtml(note.created_at || note.date)}">${escapeHtml(formatNoteDate(note))}</time>
                </div>
            </div>
            ${actions}
        </div>
        ${body}
    </article>`;
}

// Authors in the filter: only people who have notes
function renderAuthors() {
    const selected = els.author.value;
    const authors = [...new Set(notes.map((note) => note.author))].sort((a, b) => a.localeCompare(b));
    els.author.innerHTML = '<option value="">Everyone</option>'
        + authors.map((author) => `<option value="${escapeHtml(author)}">${escapeHtml(author)}</option>`).join('');
    els.author.value = authors.includes(selected) ? selected : '';
}

function renderNotes() {
    const visible = visibleNotes();
    const total = notes.length;
    els.count.textContent = visible.length === total
        ? `${total} ${total === 1 ? 'note' : 'notes'}`
        : `${visible.length} of ${total}`;

    if (total === 0)
        els.list.innerHTML = '<p class="empty-state">No notes yet. Be the first to write one.</p>';
    else if (visible.length === 0)
        els.list.innerHTML = '<p class="empty-state">No notes match the filter.</p>';
    else
        els.list.innerHTML = visible.map(noteHTML).join('');

    justAddedId = null;
    els.resetBtn.disabled = !els.author.value && !els.startDate.value && !els.endDate.value;
}

function updateCounter() {
    els.counter.textContent = `${els.text.value.length} / ${els.text.maxLength}`;
}

// ---------- Actions ----------

async function addNote() {
    const title = els.title.value.trim();
    if (!title) {
        els.title.classList.add('invalid');
        shake(els.title);
        els.title.focus();
        return;
    }

    els.addBtn.disabled = true;
    try {
        const response = await authFetch('/notes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, text: els.text.value.trim() }),
        });
        if (!response.ok)
            throw new Error(`HTTP ${response.status}`);
        const note = await response.json();
        notes.push(note);
        justAddedId = note.id;
        els.title.value = '';
        els.text.value = '';
        updateCounter();

        renderAuthors();
        // If the filter would hide the new note, clear it
        if (!visibleNotes().some((visible) => visible.id === note.id)) {
            els.author.value = '';
            els.startDate.value = '';
            els.endDate.value = '';
        }
        renderNotes();
    } catch (error) {
        console.error('Could not add the note:', error);
        shake(els.addBtn);
    } finally {
        els.addBtn.disabled = false;
    }
}

async function saveNote(note, button) {
    const textarea = button.closest('.note').querySelector('textarea');
    button.disabled = true;
    const response = await authFetch(`/notes/${encodeURIComponent(note.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textarea.value.trim() }),
    });
    if (!response.ok) {
        console.error('Could not save the note:', response.status);
        button.disabled = false;
        shake(button);
        return;
    }
    Object.assign(note, await response.json());
    editingId = null;
    renderNotes();
}

async function deleteNote(note, button) {
    button.disabled = true;
    const response = await authFetch(`/notes/${encodeURIComponent(note.id)}`, { method: 'DELETE' });
    if (!response.ok) {
        console.error('Could not delete the note:', response.status);
        button.disabled = false;
        shake(button);
        return;
    }
    button.closest('.note').classList.add('removing');
    setTimeout(() => {
        notes = notes.filter((other) => other.id !== note.id);
        renderAuthors();
        renderNotes();
    }, 250);
}

function startEditing(note) {
    editingId = note.id;
    renderNotes();
    const textarea = els.list.querySelector(`[data-note-id="${CSS.escape(note.id)}"] textarea`);
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
}

// ---------- Events ----------

els.addBtn.addEventListener('click', addNote);
els.text.addEventListener('input', updateCounter);
els.title.addEventListener('input', () => els.title.classList.remove('invalid'));
// Ctrl+Enter (Cmd+Enter on a Mac) adds the note
els.composer.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey))
        addNote();
});

for (const input of [els.author, els.startDate, els.endDate])
    input.addEventListener('change', renderNotes);

els.resetBtn.addEventListener('click', () => {
    els.author.value = '';
    els.startDate.value = '';
    els.endDate.value = '';
    renderNotes();
});

els.list.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button)
        return;
    const note = notes.find((item) => item.id === button.dataset.id);
    if (!note)
        return;

    switch (button.dataset.action) {
        case 'edit':
            startEditing(note);
            break;
        case 'cancel':
            editingId = null;
            renderNotes();
            break;
        case 'save':
            saveNote(note, button);
            break;
        case 'delete':
            deleteNote(note, button);
            break;
    }
});

// While editing: Ctrl+Enter saves, Escape cancels
els.list.addEventListener('keydown', (event) => {
    if (!editingId || event.target.tagName !== 'TEXTAREA')
        return;
    const card = event.target.closest('.note');
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey))
        card.querySelector('[data-action="save"]').click();
    else if (event.key === 'Escape')
        card.querySelector('[data-action="cancel"]').click();
});

// ---------- Start ----------

(async function init() {
    if (getAccessToken()) {
        await refreshTokens(); // keeps the session alive; clears it if it has expired
        currentUser = getAccessToken() ? readUserFromToken(getAccessToken()) : null;
    }
    renderHeader();
    updateCounter();

    try {
        const response = await fetch('/notes');
        if (!response.ok)
            throw new Error(`HTTP ${response.status}`);
        notes = await response.json();
    } catch (error) {
        console.error('Could not load notes:', error);
        els.list.innerHTML = '<p class="empty-state">Could not load the notes. Try reloading the page.</p>';
        return;
    }
    renderAuthors();
    renderNotes();
})();
