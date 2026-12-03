const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
let signup = params.get('mode') === 'signup';
let busy = false;
const credentials = $('#credentials');
const profileForm = $('#profile');
const passwordInput = $('#account-password');
function status(message, error = false) {
  $('#status').textContent = message;
  $('#status').dataset.error = String(error);
}
function showPassword(reveal) {
  passwordInput.type = reveal ? 'text' : 'password';
  $('#show-password').textContent = reveal ? 'Hide' : 'Show';
  $('#show-password').setAttribute('aria-pressed', String(reveal));
}
try {
  const destination = new URL(params.get('return') || '../', location.href);
  const accountPath = new URL('./', location.href).pathname;
  if (destination.origin === location.origin && !destination.pathname.startsWith(accountPath)) $('#return').href = destination.href;
} catch (error) {
  console.error('Invalid account return URL:', error);
  status('The return link is invalid. Continue to the app catalog instead.', true);
}
function mode() {
  $('#heading').textContent = signup ? 'Create your account' : 'Sign in';
  $('#description').textContent = signup ? 'Choose a username and password.' : 'One sign-in for all your apps.';
  $('#submit').textContent = signup ? 'Create account' : 'Sign in';
  $('#switch').textContent = signup ? 'Already have an account? Sign in' : 'Create an account';
  passwordInput.autocomplete = signup ? 'new-password' : 'current-password';
  showPassword(false);
  $('#signup-help').hidden = !signup;
}
function render(session) {
  credentials.hidden = Boolean(session);
  profileForm.hidden = !session;
  $('#administration').hidden = !session?.profile.is_admin;
  $('#persona-notice').hidden = !session?.impersonating;
  if (!session) { mode(); return; }
  $('#heading').textContent = 'Your account';
  $('#description').textContent = 'Your profile, shared across your apps.';
  $('#username').textContent = session.profile.username;
  profileForm.elements.display_name.value = session.profile.display_name;
  $('#photo').hidden = !session.profile.photo_url;
  if (session.profile.photo_url) $('#photo').src = session.profile.photo_url;
  else $('#photo').removeAttribute('src');
  $('#avatar-placeholder').hidden = Boolean(session.profile.photo_url);
  $('#avatar-placeholder').textContent = session.profile.username.slice(0, 1).toUpperCase();
  $('#remove-photo').hidden = !session.profile.photo_url;
}
async function action(operation) {
  if (busy) return;
  busy = true;
  document.querySelector('main').setAttribute('aria-busy', 'true');
  const buttons = [...document.querySelectorAll('button')];
  buttons.forEach(button => { button.disabled = true; });
  credentials.inert = true;
  profileForm.inert = true;
  status('');
  try { await operation(); } catch (error) {
    status(error.message, true);
  } finally {
    busy = false;
    document.querySelector('main').removeAttribute('aria-busy');
    credentials.inert = false;
    profileForm.inert = false;
    buttons.forEach(button => { button.disabled = false; });
  }
}
$('#switch').onclick = () => { signup = !signup; mode(); status(''); };
$('#show-password').onclick = () => showPassword(passwordInput.type === 'password');
credentials.onsubmit = event => {
  event.preventDefault();
  action(async () => {
    const data = new FormData(event.target);
    await AppAuth[signup ? 'signup' : 'login'](data.get('username'), data.get('password'));
    event.target.reset();
    location.assign($('#return').href);
  });
};
$('#logout').onclick = () => action(async () => {
  await AppAuth.logout();
  status('Signed out of all apps on this browser.');
});
$('#return-admin').onclick = () => action(async () => {
  await AppAuth.returnAdmin();
  status('Returned to your account.');
});
profileForm.onsubmit = event => {
  event.preventDefault();
  action(async () => {
    const data = new FormData(event.target);
    const file = data.get('photo');
    let photo = data.get('remove') ? '' : AppAuth.current.profile.photo_url;
    if (file.size) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 250 * 1024) {
        throw new Error('Choose a PNG, JPEG or WebP photo under 250 KB.');
      }
      photo = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read the selected photo.'));
        reader.readAsDataURL(file);
      });
    }
    await AppAuth.updateProfile({ display_name: data.get('display_name'), photo_url: photo });
    profileForm.elements.photo.value = '';
    profileForm.elements.remove.checked = false;
    status('Profile saved for all apps.');
  });
};
mode();
AppAuth.subscribe(render);
try {
  if (AppAuth.canShowSignInImmediately()) {
    render(null);
    AppAuth.session().then(() => {
      if (!busy) status('');
    }).catch(error => status(error.message, true));
  } else {
    action(async () => render(await AppAuth.session()));
  }
} catch (error) {
  status(error.message, true);
}
