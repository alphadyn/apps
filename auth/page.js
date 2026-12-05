const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
let signup = params.get('mode') === 'signup';
let busy = false;
let profileDirty = false;
let profileSnapshot = null;
let renderedUserId = null;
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
  const appsHome = new URL('../', location.href);
  if (destination.origin === location.origin && !destination.pathname.startsWith(accountPath)) {
    $('#return').href = destination.href;
    $('#return').hidden = destination.href === appsHome.href;
  }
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
function updateProfileActions() {
  const data = new FormData(profileForm);
  profileDirty = Boolean(profileSnapshot && (
    data.get('display_name') !== profileSnapshot.display_name ||
    data.get('photo').size > 0 ||
    (data.get('remove') === 'on' && Boolean(profileSnapshot.photo_url))
  ));
  $('#profile-state').textContent = profileDirty ? 'Unsaved changes' : '';
  $('#save-profile').disabled = !profileDirty;
  $('#discard-profile').hidden = !profileDirty;
}
function syncProfile(session) {
  profileSnapshot = session ? {
    display_name: session.profile.display_name || '',
    photo_url: session.profile.photo_url,
  } : null;
  profileForm.elements.display_name.value = profileSnapshot?.display_name || '';
  profileForm.elements.photo.value = '';
  profileForm.elements.remove.checked = false;
  updateProfileActions();
}
function render(session) {
  credentials.hidden = Boolean(session);
  profileForm.hidden = !session;
  $('#account-actions').hidden = !session;
  $('#logout').hidden = !session;
  $('#administration').hidden = !session?.profile.is_admin;
  $('#persona-notice').hidden = !session?.impersonating;
  const userChanged = session?.user.id !== renderedUserId;
  renderedUserId = session?.user.id ?? null;
  if (!session) {
    profileDirty = false;
    profileSnapshot = null;
    mode();
    return;
  }
  $('#heading').textContent = 'Your account';
  $('#description').textContent = 'Manage your profile and session across Alphadyn Apps.';
  $('#username').textContent = session.profile.username;
  $('#display-name').textContent = session.profile.display_name || session.profile.username;
  if (userChanged || !profileDirty) syncProfile(session);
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
  const disabledStates = buttons.map(button => button.disabled);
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
    buttons.forEach((button, index) => { button.disabled = disabledStates[index]; });
    updateProfileActions();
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
$('#logout').onclick = () => {
  if (profileDirty && !window.confirm('Discard unsaved profile changes and sign out?')) return;
  action(async () => {
    await AppAuth.logout();
    status('Signed out of all apps on this browser.');
  });
};
$('#return-admin').onclick = () => {
  if (profileDirty && !window.confirm('Discard unsaved profile changes and return to your account?')) return;
  action(async () => {
    await AppAuth.returnAdmin();
    status('Returned to your account.');
  });
};
profileForm.addEventListener('input', updateProfileActions);
profileForm.addEventListener('change', updateProfileActions);
$('#discard-profile').onclick = () => {
  if (profileDirty && !window.confirm('Discard your unsaved profile changes?')) return;
  syncProfile(AppAuth.current);
  status('');
};
profileForm.onsubmit = event => {
  event.preventDefault();
  action(async () => {
    const data = new FormData(event.target);
    const file = data.get('photo');
    const changes = { display_name: data.get('display_name') };
    if (data.get('remove')) changes.photo_url = '';
    if (file.size) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 250 * 1024) {
        throw new Error('Choose a PNG, JPEG or WebP photo under 250 KB.');
      }
      changes.photo_url = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read the selected photo.'));
        reader.readAsDataURL(file);
      });
    }
    await AppAuth.updateProfile(changes);
    syncProfile(AppAuth.current);
    status('Profile saved for all apps.');
  });
};
window.addEventListener('beforeunload', event => {
  if (profileDirty) { event.preventDefault(); event.returnValue = ''; }
});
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
