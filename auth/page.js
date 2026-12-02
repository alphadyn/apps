const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
let signup = params.get('mode') === 'signup';
let busy = false;
try {
  const destination = new URL(params.get('return') || '../', location.href);
  const accountPath = new URL('./', location.href).pathname;
  if (destination.origin === location.origin && !destination.pathname.startsWith(accountPath)) $('#return').href = destination.href;
} catch (error) {
  console.error('Invalid account return URL:', error);
  $('#status').textContent = 'The return link is invalid. Continue to the app catalog instead.';
}
function mode() {
  $('#heading').textContent = signup ? 'Create your account' : 'Sign in';
  $('#description').textContent = signup ? 'A username. A password. All your apps.' : 'One account for your Alphadyn apps.';
  $('#submit').textContent = signup ? 'Create account' : 'Sign in';
  $('#switch').textContent = signup ? 'Already have an account? Sign in' : 'Create an account';
  $('#credentials [name=password]').autocomplete = signup ? 'new-password' : 'current-password';
  $('#account-password').type = 'password';
  $('#show-password').textContent = 'Show';
  $('#show-password').setAttribute('aria-pressed', 'false');
  $('#signup-help').hidden = !signup;
}
function render(session) {
  $('#credentials').hidden = Boolean(session);
  $('#profile').hidden = !session;
  $('#administration').hidden = !session?.profile.is_admin;
  if (!session) { mode(); return; }
  $('#heading').textContent = 'Your account';
  $('#description').textContent = 'Your profile, wherever you sign in.';
  $('#username').textContent = session.profile.username;
  $('#profile [name=display_name]').value = session.profile.display_name;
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
  $('#status').textContent = '';
  $('#status').dataset.error = 'false';
  try { await operation(); } catch (error) {
    $('#status').textContent = error.message;
    $('#status').dataset.error = 'true';
  } finally {
    busy = false;
    document.querySelector('main').removeAttribute('aria-busy');
    buttons.forEach(button => { button.disabled = false; });
  }
}
$('#switch').onclick = () => { signup = !signup; mode(); $('#status').textContent = ''; };
$('#show-password').onclick = () => {
  const password = $('#account-password');
  const reveal = password.type === 'password';
  password.type = reveal ? 'text' : 'password';
  $('#show-password').textContent = reveal ? 'Hide' : 'Show';
  $('#show-password').setAttribute('aria-pressed', String(reveal));
};
$('#credentials').onsubmit = event => {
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
  $('#status').textContent = 'Signed out of all apps on this browser.';
});
$('#profile').onsubmit = event => {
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
    $('#profile [name=photo]').value = '';
    $('#profile [name=remove]').checked = false;
    $('#status').textContent = 'Profile saved for all apps.';
  });
};
mode();
AppAuth.subscribe(render);
action(async () => render(await AppAuth.session()));
