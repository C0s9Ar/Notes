// Log in page

const loginForm = document.getElementById('loginForm');
const loginInput = document.getElementById('loginInput');
const passwordInput = document.getElementById('passwordInput');
const formError = document.getElementById('formError');
const submitBtn = document.getElementById('submitBtn');

// Already logged in: go straight to the notes
if (localStorage.getItem('accessToken'))
    window.location.href = '/';

function showError(message) {
    formError.textContent = message;
    formError.hidden = false;
    formError.classList.remove('shake');
    void formError.offsetWidth; // restarts the animation
    formError.classList.add('shake');
}

loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const login = loginInput.value.trim();
    const password = passwordInput.value.trim();

    if (!login || !password) {
        showError('Enter your login and password.');
        return;
    }

    submitBtn.disabled = true;
    try {
        const response = await fetch('/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ login, password }),
        });
        const data = await response.json();
        if (!response.ok || !data.access_token) {
            showError('Wrong login or password.');
            return;
        }
        localStorage.setItem('accessToken', data.access_token);
        localStorage.setItem('refreshToken', data.refresh_token);
        window.location.href = '/';
    } catch (error) {
        console.error('Login failed:', error);
        showError('Could not reach the server. Try again.');
    } finally {
        submitBtn.disabled = false;
    }
});
