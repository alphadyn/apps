const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
let signup = params.get('mode') === 'signup';
try {
  const destination = new URL(params.get('return') || '../', location.href);
  const accountPath = new URL('./', location.href).pathname;
  if (destination.origin === location.origin && !destination.pathname.startsWith(accountPath)) $('#return').href = destination.href;
} catch (error) {
  console.error('Invalid account return URL:', error);
  $('#status').textContent = 'The return link is invalid. Continue to the app catalog instead.';
}
function mode() {
  $('#submit').textContent = signup ? 'Create account' : 'Sign in';
  $('#switch').textContent = signup ? 'Already have an account? Sign in' : 'Create an account';
  $('#credentials [name=password]').autocomplete = signup ? 'new-password' : 'current-password';
}
function render(session) {
  $('#credentials').hidden = Boolean(session);
  $('#profile').hidden = !session;
  $('#administration').hidden = !session?.profile.is_admin;
  if (!session) return;
  $('#username').textContent = session.profile.username;
  $('#profile [name=display_name]').value = session.profile.display_name;
  $('#photo').hidden = !session.profile.photo_url;
  $('#photo').src = session.profile.photo_url || '';
}
async function action(operation) {
  const buttons = [...document.querySelectorAll('button')];
  buttons.forEach(button => { button.disabled = true; });
  $('#status').textContent = '';
  try { await operation(); } catch (error) { $('#status').textContent = error.message; }
  finally { buttons.forEach(button => { button.disabled = false; }); }
}
$('#switch').onclick = () => { signup = !signup; mode(); };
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
