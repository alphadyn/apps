(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const apps = { folio: 'Folio', people: 'People', pulse: 'Pulse', experiences: 'Experiences', 'weight-tracker': 'Weight Tracker' };
  let users = [];
  let spaces = [];
  let selected = null;
  function text(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }
  async function action(operation) {
    const buttons = [...document.querySelectorAll('button')];
    buttons.forEach(button => { button.disabled = true; });
    $('#status').textContent = '';
    try { await operation(); } catch (error) {
      $('#status').textContent = error.message;
    } finally { buttons.forEach(button => { if (button.isConnected) button.disabled = false; }); }
  }
  function renderUsers() {
    const query = $('#search').value.toLowerCase();
    $('#users').replaceChildren();
    users.filter(user => `${user.username} ${user.display_name}`.toLowerCase().includes(query)).forEach(user => {
      const button = text('button', `${user.username} - ${user.display_name || 'No display name'}${user.is_admin ? ' (SSO admin)' : ''}${user.disabled ? ' (disabled)' : ''}`);
      button.type = 'button';
      button.onclick = () => edit(user);
      $('#users').append(button);
    });
  }
  function edit(user) {
    selected = user.id;
    $('#editor').hidden = false;
    $('#editing').textContent = `Editing ${user.username}`;
    for (const name of ['username', 'display_name', 'pulse_role', 'experiences_role']) $('#edit').elements[name].value = user[name] || 'user';
    for (const name of ['is_admin', 'disabled']) $('#edit').elements[name].checked = user[name];
    $('#permissions').replaceChildren();
    for (const [app, title] of Object.entries(apps)) {
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.name = app;
      checkbox.checked = user.permissions[app] !== false;
      label.append(checkbox, document.createTextNode(` Allow ${title}`));
      $('#permissions').append(label);
    }
    $('#memberships').replaceChildren(...user.folio_memberships.map(m => text('li', `${m.name}: ${m.role}`)));
    if (!user.folio_memberships.length) $('#memberships').append(text('li', 'No workspace memberships.'));
    const workspace = $('#membership').elements.space_id;
    workspace.replaceChildren(...spaces.map(space => {
      const option = text('option', space.name);
      option.value = space.id;
      return option;
    }));
    $('#membership').hidden = !spaces.length;
    $('#password').reset();
    $('#delete').reset();
  }
  async function load() {
    const data = await AppAuth.admin();
    users = data.users;
    spaces = data.spaces;
    renderUsers();
    $('#audit').replaceChildren(...data.audit.map(row => text('li', `${new Date(row.created_at).toLocaleString()} - ${row.action} - actor ${row.actor_id || 'bootstrap'} - user ${row.target_id || ''}`)));
    if (selected) {
      const user = users.find(user => user.id === selected);
      if (user) edit(user);
      else { selected = null; $('#editor').hidden = true; }
    }
  }
  $('#search').oninput = renderUsers;
  $('#refresh').onclick = () => action(load);
  $('#create').onsubmit = event => {
    event.preventDefault();
    action(async () => {
      const data = new FormData(event.target);
      await AppAuth.admin({ action: 'create', username: data.get('username'), password: data.get('password') });
      event.target.reset();
      await load();
      $('#status').textContent = 'Account created. Select it to edit privileges.';
    });
  };
  $('#edit').onsubmit = event => {
    event.preventDefault();
    action(async () => {
      const form = event.target.elements;
      const changes = Object.fromEntries(['username', 'display_name', 'pulse_role', 'experiences_role'].map(name => [name, form[name].value]));
      changes.is_admin = form.is_admin.checked;
      changes.disabled = form.disabled.checked;
      changes.permissions = Object.fromEntries(Object.keys(apps).map(app => [app, form[app].checked]));
      await AppAuth.admin({ action: 'update', id: selected, changes });
      await load();
      $('#status').textContent = 'Account and permissions saved.';
    });
  };
  $('#membership').onsubmit = event => {
    event.preventDefault();
    action(async () => {
      await AppAuth.admin({ action: 'update', id: selected, changes: { folio_membership: Object.fromEntries(new FormData(event.target)) } });
      await load();
      $('#status').textContent = 'Membership saved.';
    });
  };
  $('#password').onsubmit = event => {
    event.preventDefault();
    action(async () => {
      await AppAuth.admin({ action: 'password', id: selected, password: new FormData(event.target).get('password') });
      event.target.reset();
      await load();
      $('#status').textContent = 'Account password reset. Existing journal encryption passwords are unchanged.';
    });
  };
  $('#delete').onsubmit = event => {
    event.preventDefault();
    action(async () => {
      await AppAuth.admin({ action: 'delete', id: selected, confirm: new FormData(event.target).get('confirm') });
      await load();
      $('#status').textContent = 'Account permanently deleted.';
    });
  };
  action(async () => {
    const session = await AppAuth.session();
    if (!session?.profile.is_admin) throw new Error('Sign in with an enabled SSO administrator account to continue.');
    await load();
    $('#dashboard').hidden = false;
    $('#status').textContent = 'Administrator access verified.';
  });
})();
