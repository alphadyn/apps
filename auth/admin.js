(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const apps = {
    folio: { title: 'Folio', description: 'Workspace membership is managed separately.' },
    people: { title: 'People', description: 'Standard app access.' },
    pulse: { title: 'Pulse', role: 'pulse_role' },
    experiences: { title: 'Experiences', role: 'experiences_role' },
    'weight-tracker': { title: 'Weight Tracker', description: 'Private journals remain individual.' },
  };
  const editForm = $('#edit');
  const accountFields = ['username', 'display_name', 'pulse_role', 'experiences_role'];
  const accountFlags = ['is_admin', 'disabled'];
  let users = [];
  let spaces = [];
  let selected = null;
  let dirty = false;
  let baseline = '';
  let busy = false;

  function text(tag, value, className) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  }
  function fillAvatar(node, user) {
    const initials = (user.display_name || user.username || '?').trim().slice(0, 1).toUpperCase();
    node.replaceChildren();
    if (!user.photo_url) {
      node.textContent = initials;
      return;
    }
    const image = document.createElement('img');
    image.alt = '';
    image.src = user.photo_url;
    image.onerror = () => {
      if (image.parentElement === node) node.replaceChildren(text('span', initials));
    };
    node.append(image);
  }
  function status(message, error = false) {
    $('#status').textContent = message;
    $('#status').dataset.error = String(error);
  }
  function setDirty(value) {
    dirty = value;
    $('#save-state').textContent = value ? 'Unsaved changes' : '';
    $('#save-account').disabled = !value || !editForm.checkValidity();
  }
  function formState() {
    return JSON.stringify([...editForm.elements]
      .filter(field => field.name && !field.disabled)
      .map(field => [field.name, field.type === 'checkbox' ? field.checked : field.value]));
  }
  function updateDirty() {
    setDirty(formState() !== baseline);
  }
  function canDiscard() {
    return !dirty || window.confirm('Discard unsaved account changes?');
  }
  async function action(operation) {
    if (busy) return;
    busy = true;
    $('#dashboard').inert = true;
    $('#dashboard').setAttribute('aria-busy', 'true');
    status('Working...');
    let focus;
    try { focus = await operation(); } catch (error) {
      status(error.message, true);
    } finally {
      busy = false;
      $('#dashboard').inert = false;
      $('#dashboard').removeAttribute('aria-busy');
      focus?.focus();
    }
  }
  function renderUsers() {
    const query = $('#search').value.trim().toLowerCase();
    const filter = $('#user-filter').value;
    const app = $('#app-filter').value;
    const appAccess = $('#app-access-filter').value;
    const sort = $('#sort-users').value;
    const activeFilters = Number(filter !== 'all') + Number(app !== 'all');
    const filtered = Boolean(query || activeFilters || sort !== 'username');
    const terms = query ? query.split(/\s+/) : [];
    const matches = users.filter(user => {
      const fields = [user.username, user.display_name || '', ...(user.email_aliases || [])]
        .map(value => value.toLowerCase());
      const canAccess = !user.disabled && user.permissions[app] !== false;
      return terms.every(term => fields.some(value => value.includes(term))) &&
        (filter === 'all' || (filter === 'enabled' && !user.disabled) ||
          (filter === 'admin' && user.is_admin) || (filter === 'disabled' && user.disabled)) &&
        (app === 'all' || (appAccess === 'allowed' ? canAccess : !canAccess));
    }).sort((a, b) => {
      const nameA = sort === 'name' ? (a.display_name || a.username) : a.username;
      const nameB = sort === 'name' ? (b.display_name || b.username) : b.username;
      return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' }) ||
        a.username.localeCompare(b.username, undefined, { sensitivity: 'base' });
    });
    $('#user-count').textContent = users.length;
    $('#search-result').textContent = `${matches.length} of ${users.length} accounts`;
    $('#clear-filters').hidden = !filtered;
    $('#app-access-filter-field').hidden = app === 'all';
    $('#filter-count').hidden = !activeFilters;
    $('#filter-count').textContent = activeFilters ? `(${activeFilters} active)` : '';
    $('#users').replaceChildren(...matches.map(user => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'user-row';
      const avatar = text('span', '', 'user-avatar');
      avatar.setAttribute('aria-hidden', 'true');
      fillAvatar(avatar, user);
      const details = document.createElement('span');
      details.className = 'user-details';
      details.append(text('strong', user.display_name || user.username));
      if (user.display_name && user.display_name !== user.username) {
        details.append(text('span', user.username, 'user-meta'));
      }
      const alias = terms.length && (user.email_aliases || []).find(value =>
        terms.some(term => value.toLowerCase().includes(term)));
      if (alias) details.append(text('span', `Alias: ${alias}`, 'user-meta'));
      const badges = document.createElement('span');
      badges.className = 'user-badges';
      badges.append(text('span', user.disabled ? 'Disabled' : 'Enabled', user.disabled ? 'badge user-disabled' : 'badge user-enabled'));
      if (user.is_admin) badges.append(text('span', 'SSO admin', 'badge'));
      const blocked = Object.keys(apps).filter(key => user.permissions[key] === false).length;
      if (blocked) badges.append(text('span', `${blocked} app ${blocked === 1 ? 'block' : 'blocks'}`, 'badge'));
      details.append(badges);
      button.append(avatar, details);
      button.onclick = () => {
        if (!canDiscard()) return;
        edit(user);
        renderUsers();
        $('#editing').focus();
      };
      return button;
    }));
    if (!matches.length) {
      $('#users').append(text('p', users.length ? 'No accounts match your filters.' : 'No accounts yet.', 'muted small'));
    }
  }
  function closeEditor() {
    selected = null;
    editForm.elements.initial_password.value = '';
    $('#password').reset();
    $('#delete').reset();
    setDirty(false);
    $('#editor').hidden = true;
    delete $('#dashboard').dataset.editing;
    renderUsers();
  }
  function edit(user) {
    const creating = !user.id;
    const changed = creating || selected !== user.id;
    selected = user.id || null;
    setDirty(false);
    $('#editor').hidden = false;
    $('#dashboard').dataset.editing = 'true';
    $('#editing').textContent = creating ? 'New account' : user.username;
    const avatar = $('#account-avatar');
    avatar.hidden = creating;
    fillAvatar(avatar, user);
    $('#save-account').textContent = creating ? 'Create account' : 'Save changes';
    $('#display-name-field').hidden = creating;
    $('#initial-password-field').hidden = !creating;
    editForm.elements.initial_password.disabled = !creating;
    editForm.elements.initial_password.required = creating;
    editForm.elements.initial_password.value = '';
    $('#new-account-note').hidden = !creating;
    $('#email-aliases-field').hidden = creating;
    editForm.elements.email_aliases.value = (user.email_aliases || []).join('\n');
    $('#access-settings').hidden = creating;
    $('#existing-account-actions').hidden = creating;
    $('#persona-section').hidden = creating || user.is_admin || user.disabled;
    for (const name of accountFlags) editForm.elements[name].checked = user[name];
    $('#permissions').replaceChildren(...Object.entries(apps).map(([app, config]) => {
      const card = document.createElement('div');
      card.className = 'app-card';
      const label = document.createElement('label');
      label.className = 'app-access';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.name = app;
      checkbox.checked = user.permissions[app] !== false;
      label.append(checkbox, text('span', `Allow ${config.title}`));
      card.append(label);
      if (config.role) {
        const roleLabel = document.createElement('label');
        roleLabel.append(document.createTextNode(`${config.title} role`));
        const role = document.createElement('select');
        role.name = config.role;
        for (const [value, title] of [['user', 'User'], ['admin', 'Administrator']]) {
          const option = text('option', title);
          option.value = value;
          role.append(option);
        }
        roleLabel.append(role);
        card.append(roleLabel);
      } else {
        card.append(text('p', config.description, 'muted small'));
      }
      return card;
    }));
    for (const name of accountFields) {
      editForm.elements[name].value = user[name] ?? (name.endsWith('_role') ? 'user' : '');
    }
    $('#memberships').replaceChildren(...user.folio_memberships.map(m => text('li', `${m.name}: ${m.role}`)));
    if (!user.folio_memberships.length) $('#memberships').append(text('li', 'No workspace memberships.', 'muted small'));
    $('#membership').elements.space_id.replaceChildren(...spaces.map(space => {
      const option = text('option', space.name);
      option.value = space.id;
      return option;
    }));
    $('#membership').hidden = !spaces.length;
    $('#password').reset();
    $('#delete').reset();
    baseline = formState();
    if (changed) $('#editor').querySelectorAll('details').forEach(section => { section.open = false; });
  }
  function renderAudit(rows) {
    const labels = { created: 'Created account', update: 'Updated account', delete: 'Deleted account', password_requested: 'Requested password reset', bootstrap: 'Initialized administrator', impersonate: 'Requested persona switch' };
    const name = id => users.find(user => user.id === id)?.username || (id ? 'Deleted account' : 'System');
    $('#audit').replaceChildren(...rows.map(row => {
      const item = document.createElement('li');
      const date = new Date(row.created_at);
      const time = text('time', date.toLocaleString());
      time.dateTime = date.toISOString();
      const description = text('span', `${labels[row.action] || row.action} - ${name(row.target_id)} by ${name(row.actor_id)}`);
      description.title = `Actor: ${row.actor_id || 'bootstrap'}; account: ${row.target_id || 'none'}`;
      item.append(time, description);
      return item;
    }));
    if (!rows.length) $('#audit').append(text('li', 'No administrator activity yet.', 'muted'));
  }
  async function load() {
    const data = await AppAuth.admin();
    users = data.users;
    spaces = data.spaces;
    if (selected) {
      const user = users.find(user => user.id === selected);
      if (user) edit(user);
      else closeEditor();
    }
    renderUsers();
    renderAudit(data.audit);
  }
  async function save(changes, message) {
    await AppAuth.admin({ action: 'update', id: selected, changes });
    setDirty(false);
    await load();
    status(message);
  }
  $('#search').oninput = renderUsers;
  $('#user-filter').onchange = renderUsers;
  $('#app-filter').onchange = renderUsers;
  $('#app-access-filter').onchange = renderUsers;
  $('#sort-users').onchange = renderUsers;
  $('#clear-filters').onclick = () => {
    $('#search').value = '';
    $('#user-filter').value = 'all';
    $('#app-filter').value = 'all';
    $('#app-access-filter').value = 'allowed';
    $('#sort-users').value = 'username';
    renderUsers();
    $('#search').focus();
  };
  editForm.addEventListener('input', updateDirty);
  editForm.addEventListener('change', updateDirty);
  function cancelEdit() {
    if (!canDiscard()) return;
    closeEditor();
    $('#search').focus();
  }
  $('#back').onclick = cancelEdit;
  $('#cancel').onclick = cancelEdit;
  $('#new-account').onclick = () => {
    if (!canDiscard()) return;
    edit({ username: '', display_name: '', is_admin: false, disabled: false, permissions: {}, folio_memberships: [] });
    renderUsers();
    editForm.elements.username.focus();
  };
  $('#refresh').onclick = () => {
    if (canDiscard()) action(async () => {
      if (!selected) closeEditor();
      await load();
      status('Accounts refreshed.');
    });
  };
  $('#persona').onclick = () => {
    if (!canDiscard()) return;
    action(async () => {
      await AppAuth.impersonate(selected);
      setDirty(false);
      location.assign(new URL('index.html', location.href));
    });
  };
  window.addEventListener('beforeunload', event => {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  });
  editForm.onsubmit = event => {
    event.preventDefault();
    const form = editForm.elements;
    if (!selected) {
      action(async () => {
        const created = await AppAuth.admin({ action: 'create', username: form.username.value, password: form.initial_password.value });
        edit({
          id: created.id, username: form.username.value,
          display_name: form.username.value.slice(0, 80),
          is_admin: false, disabled: false, permissions: {}, folio_memberships: [],
        });
        await load();
        status('Account created. Review app access and roles below.');
        return $('#editing');
      });
      return;
    }
    const changes = Object.fromEntries(accountFields.map(name => [name, form[name].value]));
    changes.email_aliases = form.email_aliases.value.split('\n').map(value => value.trim()).filter(Boolean);
    for (const name of accountFlags) changes[name] = form[name].checked;
    changes.permissions = Object.fromEntries(Object.keys(apps).map(app => [app, form[app].checked]));
    action(() => save(changes, 'Changes saved.'));
  };
  $('#membership').onsubmit = event => {
    event.preventDefault();
    if (!canDiscard()) return;
    const membership = Object.fromEntries(new FormData(event.target));
    action(() => save({ folio_membership: membership }, 'Membership saved.'));
  };
  $('#password').onsubmit = event => {
    event.preventDefault();
    if (!canDiscard()) return;
    action(async () => {
      await AppAuth.admin({ action: 'password', id: selected, password: new FormData(event.target).get('password') });
      event.target.reset();
      await load();
      status('Account password reset. Existing journal encryption passwords are unchanged.');
    });
  };
  $('#delete').onsubmit = event => {
    event.preventDefault();
    action(async () => {
      await AppAuth.admin({ action: 'delete', id: selected, confirm: new FormData(event.target).get('confirm') });
      closeEditor();
      await load();
      status('Account permanently deleted.');
      return $('#search');
    });
  };
  action(async () => {
    const session = await AppAuth.session();
    if (!session?.profile.is_admin) throw new Error('Sign in with an enabled SSO administrator account to continue.');
    await load();
    $('#dashboard').hidden = false;
    status('');
  });
})();
