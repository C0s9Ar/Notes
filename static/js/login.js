// Input Fields
const loginLoginInput = document.getElementById("loginInput");
const loginPasswordInput = document.getElementById("passwordInput");

// Buttons
const loginNotesBtn = document.getElementById("notesBtn");
const loginLoginBtn = document.getElementById("loginBtn");
const loginSignupBtn = document.getElementById("signupBtn");

// Error message
const signupErrorMsg = document.getElementById("signupErrorMsg");

// Go to main page if user is already logged in
if (localStorage.getItem('accessToken') != null)
    window.location.href = '/';

// Go to main page (notes.html)
loginNotesBtn.onclick = function(){
    window.location.href = '/';
}

// Go to login page (login.html)
loginSignupBtn.onclick = function(){
    window.location.href = 'signupPage';
}

loginLoginBtn.onclick = function(){
    var loginText = String(loginLoginInput.value).trim();
    var passwordText = String(loginPasswordInput.value).trim();

    // Check the input fields
    if (loginText === ''){
        displayErrorMSG("Login must not be empty!");
        return;
    }
    if (passwordText === ''){
        displayErrorMSG("Password must not be empty!");
        return;
    }

    fetch('/login', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
            login: loginText, 
            password: passwordText
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.access_token) { // Logged in
            localStorage.setItem('accessToken', data.access_token);
            localStorage.setItem('refreshToken', data.refresh_token);
            window.location.href = '/';
            return;
        } 
        else { // Incorrect login or password
            displayErrorMSG("Your login or password is incorrect!");
            return;
        }
    })
    .catch(error => console.error('Error during login:', error));
}

function displayErrorMSG(msg){ // Display error
    signupErrorMsg.style.display = "block";
    signupErrorMsg.innerHTML = msg;
    signupErrorMsg.classList.add("shake");
}