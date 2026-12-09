// Sign up page: creates the account and logs in right away

const signupForm = document.getElementById('signupForm');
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

function postJson(url, body) {
    return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

signupForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const login = loginInput.value.trim();
    const password = passwordInput.value.trim();

    if (login.length < 4) {
        showError('The login must be at least 4 characters.');
        return;
    }
    if (password.length < 8) {
        showError('The password must be at least 8 characters.');
        return;
    }

    submitBtn.disabled = true;
    try {
        const response = await postJson('/register', { login, password });
        if (response.status === 409) {
            showError('This login is already taken.');
            return;
        }
        if (!response.ok) {
            showError('Could not create the account. Check the login and password.');
            return;
        }

        // Log in with the new account, so the user lands on the notes page
        const loginResponse = await postJson('/login', { login, password });
        const data = await loginResponse.json();
        if (!loginResponse.ok || !data.access_token) {
            window.location.href = '/loginPage';
            return;
        }
        localStorage.setItem('accessToken', data.access_token);
        localStorage.setItem('refreshToken', data.refresh_token);
        window.location.href = '/';
    } catch (error) {
        console.error('Sign up failed:', error);
        showError('Could not reach the server. Try again.');
    } finally {
        submitBtn.disabled = false;
    }
});
