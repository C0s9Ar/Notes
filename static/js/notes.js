// Inputs
const noteTitleInput = document.getElementById('noteTitle');
const noteTextInput = document.getElementById('noteText');

// Buttons
const noteAddBtn = document.getElementById('addBtn');
const noteFilterBtn = document.getElementById('filterBtn');

// User Interface Elements
const noteUserInfoBox = document.getElementById('userInfo');
const noteList = document.getElementById('notes');
const noteCombobox = document.getElementById('combobox');
const noteStartDate = document.getElementById('startDate');
const noteEndDate = document.getElementById('endDate');

// Initialize Combobox
noteCombobox.innerHTML = `<option value="Everyone">Everyone</option>`;

// Escape user content before putting it into HTML (protects from stored XSS)
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function authHeaders(extra = {}) {
  return { ...extra, Authorization: `Bearer ${localStorage.getItem('accessToken')}` };
}

// User Session Elements
let noteLogoutBtn = null;
let noteSignupBtn = null;
let noteLoginBtn = null;

// Global Variables
let login = '';
let notesArray = [];
let isAdmin = false;

// Animations and state flags
let isAddingNote = false;
let isDeletingNote = false;

// Filter Properties
let filterName = 'Everyone';
let filterStartDate = '';
let filterEndDate = '';

// Initialize Application
(function init() {
  if (!localStorage.getItem('accessToken')) {
    localStorage.clear();
  } else {
    refreshToken();
  }
  renderNotes();
})();

// Event Listeners
noteAddBtn.addEventListener('click', handleAddNote);
noteFilterBtn.addEventListener('click', applyFilters);
noteTitleInput.addEventListener('click', resetTitleInput);
noteList.addEventListener('click', handleNoteListClick);

// Function Definitions

async function renderNotes() {
  await loadUserInfo();
  await loadNotes();
  await setMinMaxDate();
  await updateUserCombobox();
  noteList.innerHTML = '';

  if (notesArray.length === 0) {
    noteList.innerHTML = `<h2>There are no notes!</h2>`;
    return;
  }

  noteCombobox.value = filterName;

  for (let [index, note] of notesArray.slice().reverse().entries()) {
    if (
      (filterName !== 'Everyone' && note.author !== filterName) ||
      (filterStartDate && note.date < filterStartDate) ||
      (filterEndDate && note.date > filterEndDate)
    ) {
      continue;
    }

    const noteHTML = createNoteHTML(note, notesArray.length - 1 - index);
    noteList.insertAdjacentHTML('beforeend', noteHTML);
  }

}


function createNoteHTML(note, index) {
  const isAuthor = localStorage.getItem('accessToken') && note.author === login;
  const fadeInClass = isAddingNote && index === 0 ? 'fade-in' : '';
  isAddingNote = false;

  let buttonsHTML = '';
  if (isAuthor || isAdmin) {
    buttonsHTML = `
      <button data-index="${index}" class="editBtn listBtns">Edit</button>
      <button data-index="${index}" class="removeBtn listBtns">Delete</button>
    `;
  }

  return `
    <div class="noteBG ${fadeInClass}">
      <div class="note">
        <input class="inputTitleList" readonly value="${escapeHtml(note.title)}">
        <textarea class="inputTextList" readonly>${escapeHtml(note.text)}</textarea>
        <input class="loginText" readonly value="${escapeHtml(note.author)}">
        <h4 class="dateText">${escapeHtml(note.date)}</h4>
        ${buttonsHTML}
      </div>
    </div>
  `;
}

async function updateUserCombobox() {
  let usersArray = [];
  await fetch('/users')
    .then((response) => response.json())
    .then((data) => {
      usersArray = data;
    })
    .catch((error) => {
      console.error(error);
    });
  noteCombobox.innerHTML = '';
  usersArray.forEach((user) => {
    noteCombobox.insertAdjacentHTML(
      'beforeend',
      `<option value="${escapeHtml(user.username)}">${escapeHtml(user.username)}</option>`
    );
  });
}

function resetTitleInput() {
  noteTitleInput.classList.remove('shake');
  noteTitleInput.style.color = '#0F0F0F';
  noteTitleInput.placeholder = 'Title';
}

function handleNoteListClick(event) {
  refreshToken();
  const element = event.target;
  const index = element.dataset.index;

  if (index === undefined) return;

  if (element.classList.contains('removeBtn') && !isDeletingNote) {
    deleteNoteAtIndex(index, element);
  } else if (element.classList.contains('editBtn')) {
    toggleEditMode(element);
  }
}

// Sends a request with the access token; on 401 refreshes the token once and retries
async function authFetch(url, options = {}, retried = false) {
  const response = await fetch(url, { ...options, headers: authHeaders(options.headers) });
  if (response.status === 401 && !retried && (await refreshToken())) {
    return authFetch(url, options, true);
  }
  return response;
}

function deleteNoteAtIndex(index, element) {
  isDeletingNote = true;
  const noteElement = element.closest('.noteBG');
  noteElement.style.height = '0px';
  noteElement.style.margin = '0px auto';
  noteElement.innerHTML = '';

  authFetch(`/notes/${notesArray[index].id}`, { method: 'DELETE' })
    .then((response) => {
      if (!response.ok) {
        throw new Error('Failed to delete note');
      }
    })
    .then(() => {
      setTimeout(() => {
        noteElement.remove();
        notesArray.splice(index, 1);
        renderNotes();
        isDeletingNote = false;
      }, 1000);
    })
    .catch((error) => {
      isDeletingNote = false;
      console.error('Error:', error);
    });
}

function toggleEditMode(element) {
  const noteElement = element.closest('.noteBG');
  const textField = noteElement.querySelector('.inputTextList');
  const isEditing = element.textContent === 'Edit';

  element.textContent = isEditing ? 'Save' : 'Edit';
  textField.readOnly = !isEditing;

  if (isEditing) {
    textField.focus();
  } else {
    const index = element.dataset.index;
    notesArray[index].text = textField.value;

    authFetch(`/notes/${notesArray[index].id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: textField.value }),
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error('Failed to update note');
        }
        return response.json();
      })
      .catch((error) => console.error('Error:', error));
  }
}

async function handleAddNote() {
  if (!localStorage.getItem('accessToken')) {
    window.location.href = 'loginPage';
    return;
  }

  if (!noteTitleInput.value.trim()) {
    noteTitleInput.placeholder = "Title mustn't be empty!";
    noteTitleInput.style.color = 'red';
    noteTitleInput.classList.add('shake');
    noteTitleInput.value = '';
    return;
  }

  if (filterName != login) {
    filterName = 'Everyone';
  }

  // Author and date are set by the server from the token
  const newNote = {
    title: noteTitleInput.value.trim(),
    text: noteTextInput.value.trim(),
  };

  authFetch('/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(newNote),
  })
    .then(async (response) => {
      const data = await response.json();
      if (!response.ok) {
        throw new Error(`Error saving the note: ${JSON.stringify(data.detail)}`);
      }
      notesArray.push(data);
      isAddingNote = true;
      renderNotes();
    })
    .catch((error) => console.error('Error:', error));

  noteTitleInput.value = '';
  noteTextInput.value = '';
}

function loadNotes() {
  return fetch('/notes')
    .then((response) => response.json())
    .then((data) => {
      notesArray = data.map((note) => ({
        id: note.id,
        title: note.title,
        text: note.text,
        author: note.author,
        date: note.date,
      }));
    })
    .catch((error) => console.error('Ошибка при загрузке заметок:', error));
}


function getLogin() {
  const token = localStorage.getItem('accessToken');
  if (!token) return null;

  const base64Url = token.split('.')[1];
  const base64 = atob(base64Url.replace(/-/g, '+').replace(/_/g, '/'));
  const payload = JSON.parse(decodeURIComponent(escape(base64)));
  isAdmin = payload.is_admin;
  return payload.sub;
}

// Get current date "2020-10-25"
function getCurrentDate() {
  return fetch('/current_date')
    .then((response) => response.json())
    .then((data) => data.current_date)
    .catch((error) => {
      console.error(error);
      return null;
    });
}

async function setMinMaxDate() {
  let minDate;
  let maxDate;

  if (notesArray.length === 0) {
    minDate = maxDate = await getCurrentDate();
  } else {
    const dates = notesArray.map((note) => new Date(note.date).getTime());
    const minTime = Math.min(...dates);
    const maxTime = Math.max(...dates);
    minDate = new Date(minTime).toISOString().split('T')[0];
    maxDate = new Date(maxTime).toISOString().split('T')[0];
  }


  //noteStartDate.min = minDate;
  noteStartDate.value = filterStartDate || minDate;
  //noteStartDate.max = maxDate;

  
  //noteEndDate.min = minDate;
  noteEndDate.value = filterEndDate || maxDate;
  //noteEndDate.max = maxDate;
}


// Apply filter
function applyFilters() {
  filterStartDate = noteStartDate.value;
  filterEndDate = noteEndDate.value;
  filterName = noteCombobox.value;
  renderNotes();
}

// Refresh access token; resolves to true when a new token was saved
function refreshToken() {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) {
    console.error('Refresh token is missing');
    return Promise.resolve(false);
  }

  return fetch('/token/refresh', {
    method: 'POST',
    headers: { Authorization: `Bearer ${refreshToken}` },
  })
    .then((response) => response.json())
    .then((data) => {
      if (data.access_token === undefined) {
        localStorage.clear();
        location.reload();
        return false;
      }
      localStorage.setItem('accessToken', data.access_token);
      localStorage.setItem('refreshToken', data.refresh_token);
      return true;
    })
    .catch((error) => {
      console.error('Error:', error);
      return false;
    });
}

function loadUserInfo() {
  if (!localStorage.getItem('accessToken')) {
    noteUserInfoBox.innerHTML = `
      <button class="signupBtn" id="signupBtn">Sign up</button>
      <button class="loginBtn" id="loginBtn">Log in</button>
    `;
    noteSignupBtn = document.getElementById('signupBtn');
    noteLoginBtn = document.getElementById('loginBtn');

    noteSignupBtn.addEventListener('click', () => {
      window.location.href = 'signupPage';
    });
    noteLoginBtn.addEventListener('click', () => {
      window.location.href = 'loginPage';
    });
  } else {
    login = getLogin();
    noteUserInfoBox.innerHTML = `
      <h3>${escapeHtml(login)}</h3>
      <button class="loginBtn" id="logoutBtn">Log out</button>
    `;
    noteLogoutBtn = document.getElementById('logoutBtn');
    noteLogoutBtn.addEventListener('click', () => {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      window.location.href = '/';
    });
  }
  getLogin();
}
