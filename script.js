
const REDIRECT_URL = '';

(function () {
  'use strict';

  // ---------- Storage (same keys as the Wakanyenje Study app, so accounts are shared) ----------
  const USERS_KEY = 'wk_users', SESSION_KEY = 'wk_session', ATTEMPTS_KEY = 'wk_attempts';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  // ---------- Password hashing (salted SHA-256) ----------
  async function hash(password, salt) {
    const data = new TextEncoder().encode(salt + password);
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381; data.forEach(b => { h = ((h << 5) + h + b) >>> 0; }); return 'x' + h; // rare fallback
  }
  const makeSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => b.toString(16).padStart(2, '0')).join('');

  // ---------- Page elements ----------
  const $ = (s, r) => (r || document).querySelector(s);
  const form = $('.form');
  if (!form) return;
  const title = $('h2', form);
  const userIn = $('input[name="username"]', form);
  const passIn = $('input[name="password"]', form);
  const btn = $('.btnn', form);
  const btnLabel = $('a', btn);
  const linkP = $('.link', form);
  const liw = $('.liw', form);
  const icons = $('.icons', form);
  const LOGIN_LINK_HTML = linkP.innerHTML;

  // Extra fields for sign-up are copies of your inputs, so they keep your styling
  const emailIn = userIn.cloneNode();
  emailIn.type = 'email'; emailIn.name = 'email'; emailIn.placeholder = 'Enter Your Email'; emailIn.autocomplete = 'email';
  const confirmIn = passIn.cloneNode();
  confirmIn.name = 'confirm'; confirmIn.placeholder = 'Confirm Your Password'; confirmIn.autocomplete = 'new-password';
  userIn.autocomplete = 'username'; passIn.autocomplete = 'current-password';
  userIn.parentNode.insertBefore(emailIn, passIn);
  passIn.parentNode.insertBefore(confirmIn, btn);

  // Message line + welcome panel (inline styles so no CSS edits are needed)
  const msg = document.createElement('p');
  msg.setAttribute('role', 'alert');
  msg.style.cssText = 'margin:8px 0;font-size:14px;font-weight:600;text-align:center;min-height:0';
  title.insertAdjacentElement('afterend', msg);

  const welcome = document.createElement('div');
  welcome.style.cssText = 'text-align:center;padding:10px 0;color:inherit';
  welcome.hidden = true;
  title.insertAdjacentElement('afterend', welcome);

  function say(text, ok) {
    msg.textContent = text || '';
    msg.style.color = ok ? '#3ecf8e' : '#ff6b6b';
  }

  // ---------- Toast (for search and social messages) ----------
  const toastEl = document.createElement('div');
  toastEl.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#111;color:#fff;border:1px solid #ff7a00;padding:12px 20px;border-radius:10px;font:600 14px system-ui,sans-serif;z-index:9999;box-shadow:0 8px 24px rgba(0,0,0,.5);max-width:90vw;text-align:center';
  toastEl.hidden = true;
  document.body.appendChild(toastEl);
  let toastTimer;
  function toast(text) {
    toastEl.textContent = text; toastEl.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3000);
  }

  // ---------- Views: login / signup / welcome ----------
  let mode = 'login';
  function setBtn(text) { (btnLabel || btn).textContent = text; }
  function show(view) {
    mode = view;
    const auth = view !== 'welcome';
    [userIn, passIn, btn, linkP, liw, icons].forEach(el => { el.style.display = auth ? '' : 'none'; });
    emailIn.style.display = view === 'signup' ? '' : 'none';
    confirmIn.style.display = view === 'signup' ? '' : 'none';
    welcome.hidden = auth;
    say('');
    if (view === 'login') {
      title.textContent = 'LOGIN HERE'; setBtn('LOGIN');
      linkP.innerHTML = LOGIN_LINK_HTML;
      passIn.autocomplete = 'current-password';
    } else if (view === 'signup') {
      title.textContent = 'SIGN UP HERE'; setBtn('SIGN UP');
      linkP.innerHTML = 'Already have an account?<br><a href="#">Log in</a> here';
      passIn.autocomplete = 'new-password';
    } else {
      title.textContent = 'WELCOME';
    }
  }
  function showWelcome(name) {
    welcome.innerHTML = '';
    const p = document.createElement('p');
    p.style.cssText = 'font-size:18px;margin:10px 0 18px';
    p.textContent = 'Hello, ' + name + '! You are logged in.';
    const out = document.createElement('button');
    out.type = 'button'; out.textContent = 'LOG OUT'; out.className = btn.className;
    out.addEventListener('click', () => {
      try { localStorage.removeItem(SESSION_KEY); } catch (e) { }
      [userIn, passIn, emailIn, confirmIn].forEach(i => { i.value = ''; });
      show('login'); say('You have been logged out.', true);
    });
    welcome.append(p, out);
    show('welcome');
  }

  // ---------- Submit ----------
  async function submit() {
    const username = userIn.value.trim();
    const password = passIn.value;
    if (mode === 'signup') return signUp(username, emailIn.value.trim().toLowerCase(), password, confirmIn.value);
    return logIn(username.toLowerCase(), password);
  }

  async function signUp(username, email, password, confirm) {
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return say('Username must be 3-20 letters, numbers or underscores.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say('Enter a valid email address.');
    if (password.length < 8) return say('Password must be at least 8 characters.');
    if (password !== confirm) return say('Passwords do not match.');
    const users = read(USERS_KEY, []);
    if (users.some(u => u.username.toLowerCase() === username.toLowerCase() || u.email === email))
      return say('That username or email is already registered.');
    const salt = makeSalt();
    users.push({ username, email, salt, hash: await hash(password, salt), created: new Date().toISOString() });
    if (!write(USERS_KEY, users) || !write(SESSION_KEY, { username }))
      return say('Your browser is blocking saved data. Open this page with Live Server and try again.');
    done(username, 'Account created!');
  }

  async function logIn(id, password) {
    if (!id || !password) return say('Please enter your name and password.');
    const now = Date.now(), WINDOW = 5 * 60 * 1000, MAX = 5;
    const all = read(ATTEMPTS_KEY, {});
    const tries = (all[id] || []).filter(t => now - t < WINDOW);
    if (tries.length >= MAX) return say('Too many attempts. Try again in a few minutes.');
    const user = read(USERS_KEY, []).find(u => u.username.toLowerCase() === id || u.email === id);
    if (user && (await hash(password, user.salt)) === user.hash) {
      delete all[id]; write(ATTEMPTS_KEY, all);
      if (!write(SESSION_KEY, { username: user.username }))
        return say('Your browser is blocking saved data. Open this page with Live Server and try again.');
      return done(user.username, 'Login successful!');
    }
    all[id] = [...tries, now]; write(ATTEMPTS_KEY, all);
    say('Invalid name/email or password.');
  }

  function done(name, text) {
    [userIn, passIn, emailIn, confirmIn].forEach(i => { i.value = ''; });
    showWelcome(name);
    say(text, true);
    if (REDIRECT_URL) setTimeout(() => location.assign(REDIRECT_URL), 800);
  }

  // ---------- Events ----------
  // Login / sign-up button (its inner link must not jump to the top of the page)
  btn.addEventListener('click', e => { e.preventDefault(); submit(); });

  // Press Enter in any field
  [userIn, passIn, emailIn, confirmIn].forEach(i =>
    i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }));

  // "Sign up" / "Log in" link under the button
  form.addEventListener('click', e => {
    const a = e.target.closest('.link a');
    if (!a) return;
    e.preventDefault();
    show(mode === 'login' ? 'signup' : 'login');
    userIn.focus();
  });

  // Social icons: real social login needs a server (OAuth), so be honest about it
  icons.addEventListener('click', e => {
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    const icon = $('ion-icon', a);
    const name = icon ? (icon.getAttribute('name') || '').replace('logo-', '') : 'social';
    toast(name.charAt(0).toUpperCase() + name.slice(1) + ' login is not connected yet.');
  });

  // JOIN US: jump to the form in sign-up mode
  const join = $('.cn');
  if (join) join.addEventListener('click', e => {
    e.preventDefault();
    if (mode === 'welcome') return form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    show('signup');
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    userIn.focus({ preventScroll: true });
  });

  // Search: finds a matching menu item or on-page text
  const srch = $('.srch');
  const searchBtn = $('.search .btn');
  function doSearch() {
    const term = (srch.value || '').trim().toLowerCase();
    if (!term) return toast('Type something to search.');
    const link = Array.from(document.querySelectorAll('.menu a')).find(a => a.textContent.trim().toLowerCase().includes(term));
    if (link) {
      const old = link.style.cssText;
      link.style.cssText += ';outline:2px solid #ff7a00;outline-offset:4px;border-radius:4px';
      setTimeout(() => { link.style.cssText = old; }, 2200);
      return toast('Found in menu: ' + link.textContent.trim());
    }
    const content = $('.content');
    if (content && content.innerText.toLowerCase().includes(term)) {
      content.scrollIntoView({ behavior: 'smooth' });
      return toast('Found "' + srch.value.trim() + '" on this page.');
    }
    toast('No results for "' + srch.value.trim() + '".');
  }
  if (searchBtn) searchBtn.addEventListener('click', e => { e.preventDefault(); doSearch(); });
  if (srch) srch.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });

  // Menu links with href="#" should not jump to the top
  document.querySelectorAll('.menu a[href="#"]').forEach(a =>
    a.addEventListener('click', e => e.preventDefault()));

  // ---------- Start ----------
  const session = read(SESSION_KEY, null);
  const existing = session && read(USERS_KEY, []).find(u => u.username === session.username);
  if (existing) showWelcome(existing.username); else show('login');
})();// =====================================================
// Wakanyenje – login / sign-up / search script
// Works with your existing HTML (no class or id changes needed).
// Add this line just before </body>:  <script src="main.js"></script>
// =====================================================

// After a successful login, go to this page. Leave '' to just show a welcome panel.
// Example: window.WAKANYENJE_REDIRECT_URL = 'app.html';
window.WAKANYENJE_REDIRECT_URL = window.WAKANYENJE_REDIRECT_URL || '';

(function () {
  'use strict';

  // Prevent this duplicate copy of the script from running twice.
  if (document.querySelector('input[name="email"]')) return;

  // ---------- Storage (same keys as the Wakanyenje Study app, so accounts are shared) ----------
  const USERS_KEY = 'wk_users', SESSION_KEY = 'wk_session', ATTEMPTS_KEY = 'wk_attempts';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  // ---------- Password hashing (salted SHA-256) ----------
  async function hash(password, salt) {
    const data = new TextEncoder().encode(salt + password);
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381; data.forEach(b => { h = ((h << 5) + h + b) >>> 0; }); return 'x' + h; // rare fallback
  }
  const makeSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => b.toString(16).padStart(2, '0')).join('');

  // ---------- Page elements ----------
  const $ = (s, r) => (r || document).querySelector(s);
  const form = $('.form');
  if (!form) return;
  const title = $('h2', form);
  const userIn = $('input[name="username"]', form);
  const passIn = $('input[name="password"]', form);
  const btn = $('.btnn', form);
  const btnLabel = $('a', btn);
  const linkP = $('.link', form);
  const liw = $('.liw', form);
  const icons = $('.icons', form);
  const LOGIN_LINK_HTML = linkP.innerHTML;

  // Extra fields for sign-up are copies of your inputs, so they keep your styling
  const emailIn = userIn.cloneNode();
  emailIn.type = 'email'; emailIn.name = 'email'; emailIn.placeholder = 'Enter Your Email'; emailIn.autocomplete = 'email';
  const confirmIn = passIn.cloneNode();
  confirmIn.name = 'confirm'; confirmIn.placeholder = 'Confirm Your Password'; confirmIn.autocomplete = 'new-password';
  userIn.autocomplete = 'username'; passIn.autocomplete = 'current-password';
  userIn.parentNode.insertBefore(emailIn, passIn);
  passIn.parentNode.insertBefore(confirmIn, btn);

  // Message line + welcome panel (inline styles so no CSS edits are needed)
  const msg = document.createElement('p');
  msg.setAttribute('role', 'alert');
  msg.style.cssText = 'margin:8px 0;font-size:14px;font-weight:600;text-align:center;min-height:0';
  title.insertAdjacentElement('afterend', msg);

  const welcome = document.createElement('div');
  welcome.style.cssText = 'text-align:center;padding:10px 0;color:inherit';
  welcome.hidden = true;
  title.insertAdjacentElement('afterend', welcome);

  function say(text, ok) {
    msg.textContent = text || '';
    msg.style.color = ok ? '#3ecf8e' : '#ff6b6b';
  }

  // ---------- Toast (for search and social messages) ----------
  const toastEl = document.createElement('div');
  toastEl.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#111;color:#fff;border:1px solid #ff7a00;padding:12px 20px;border-radius:10px;font:600 14px system-ui,sans-serif;z-index:9999;box-shadow:0 8px 24px rgba(0,0,0,.5);max-width:90vw;text-align:center';
  toastEl.hidden = true;
  document.body.appendChild(toastEl);
  let toastTimer;
  function toast(text) {
    toastEl.textContent = text; toastEl.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3000);
  }

  // ---------- Views: login / signup / welcome ----------
  let mode = 'login';
  function setBtn(text) { (btnLabel || btn).textContent = text; }
  function show(view) {
    mode = view;
    const auth = view !== 'welcome';
    [userIn, passIn, btn, linkP, liw, icons].forEach(el => { el.style.display = auth ? '' : 'none'; });
    emailIn.style.display = view === 'signup' ? '' : 'none';
    confirmIn.style.display = view === 'signup' ? '' : 'none';
    welcome.hidden = auth;
    say('');
    if (view === 'login') {
      title.textContent = 'LOGIN HERE'; setBtn('LOGIN');
      linkP.innerHTML = LOGIN_LINK_HTML;
      passIn.autocomplete = 'current-password';
    } else if (view === 'signup') {
      title.textContent = 'SIGN UP HERE'; setBtn('SIGN UP');
      linkP.innerHTML = 'Already have an account?<br><a href="#">Log in</a> here';
      passIn.autocomplete = 'new-password';
    } else {
      title.textContent = 'WELCOME';
    }
  }
  function showWelcome(name) {
    welcome.innerHTML = '';
    const p = document.createElement('p');
    p.style.cssText = 'font-size:18px;margin:10px 0 18px';
    p.textContent = 'Hello, ' + name + '! You are logged in.';
    const out = document.createElement('button');
    out.type = 'button'; out.textContent = 'LOG OUT'; out.className = btn.className;
    out.addEventListener('click', () => {
      try { localStorage.removeItem(SESSION_KEY); } catch (e) { }
      [userIn, passIn, emailIn, confirmIn].forEach(i => { i.value = ''; });
      show('login'); say('You have been logged out.', true);
    });
    welcome.append(p, out);
    show('welcome');
  }

  // ---------- Submit ----------
  async function submit() {
    const username = userIn.value.trim();
    const password = passIn.value;
    if (mode === 'signup') return signUp(username, emailIn.value.trim().toLowerCase(), password, confirmIn.value);
    return logIn(username.toLowerCase(), password);
  }

  async function signUp(username, email, password, confirm) {
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return say('Username must be 3-20 letters, numbers or underscores.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say('Enter a valid email address.');
    if (password.length < 8) return say('Password must be at least 8 characters.');
    if (password !== confirm) return say('Passwords do not match.');
    const users = read(USERS_KEY, []);
    if (users.some(u => u.username.toLowerCase() === username.toLowerCase() || u.email === email))
      return say('That username or email is already registered.');
    const salt = makeSalt();
    users.push({ username, email, salt, hash: await hash(password, salt), created: new Date().toISOString() });
    if (!write(USERS_KEY, users) || !write(SESSION_KEY, { username }))
      return say('Your browser is blocking saved data. Open this page with Live Server and try again.');
    done(username, 'Account created!');
  }

  async function logIn(id, password) {
    if (!id || !password) return say('Please enter your name and password.');
    const now = Date.now(), WINDOW = 5 * 60 * 1000, MAX = 5;
    const all = read(ATTEMPTS_KEY, {});
    const tries = (all[id] || []).filter(t => now - t < WINDOW);
    if (tries.length >= MAX) return say('Too many attempts. Try again in a few minutes.');
    const user = read(USERS_KEY, []).find(u => u.username.toLowerCase() === id || u.email === id);
    if (user && (await hash(password, user.salt)) === user.hash) {
      delete all[id]; write(ATTEMPTS_KEY, all);
      if (!write(SESSION_KEY, { username: user.username }))
        return say('Your browser is blocking saved data. Open this page with Live Server and try again.');
      return done(user.username, 'Login successful!');
    }
    all[id] = [...tries, now]; write(ATTEMPTS_KEY, all);
    say('Invalid name/email or password.');
  }

  function done(name, text) {
    [userIn, passIn, emailIn, confirmIn].forEach(i => { i.value = ''; });
    showWelcome(name);
    say(text, true);
    if (REDIRECT_URL) setTimeout(() => location.assign(REDIRECT_URL), 800);
  }

  // ---------- Events ----------
  // Login / sign-up button (its inner link must not jump to the top of the page)
  btn.addEventListener('click', e => { e.preventDefault(); submit(); });

  // Press Enter in any field
  [userIn, passIn, emailIn, confirmIn].forEach(i =>
    i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }));

  // "Sign up" / "Log in" link under the button
  form.addEventListener('click', e => {
    const a = e.target.closest('.link a');
    if (!a) return;
    e.preventDefault();
    show(mode === 'login' ? 'signup' : 'login');
    userIn.focus();
  });

  // Social icons: real social login needs a server (OAuth), so be honest about it
  icons.addEventListener('click', e => {
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault();
    const icon = $('ion-icon', a);
    const name = icon ? (icon.getAttribute('name') || '').replace('logo-', '') : 'social';
    toast(name.charAt(0).toUpperCase() + name.slice(1) + ' login is not connected yet.');
  });

  // JOIN US: jump to the form in sign-up mode
  const join = $('.cn');
  if (join) join.addEventListener('click', e => {
    e.preventDefault();
    if (mode === 'welcome') return form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    show('signup');
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    userIn.focus({ preventScroll: true });
  });

  // Search: finds a matching menu item or on-page text
  const srch = $('.srch');
  const searchBtn = $('.search .btn');
  function doSearch() {
    const term = (srch.value || '').trim().toLowerCase();
    if (!term) return toast('Type something to search.');
    const link = Array.from(document.querySelectorAll('.menu a')).find(a => a.textContent.trim().toLowerCase().includes(term));
    if (link) {
      const old = link.style.cssText;
      link.style.cssText += ';outline:2px solid #ff7a00;outline-offset:4px;border-radius:4px';
      setTimeout(() => { link.style.cssText = old; }, 2200);
      return toast('Found in menu: ' + link.textContent.trim());
    }
    const content = $('.content');
    if (content && content.innerText.toLowerCase().includes(term)) {
      content.scrollIntoView({ behavior: 'smooth' });
      return toast('Found "' + srch.value.trim() + '" on this page.');
    }
    toast('No results for "' + srch.value.trim() + '".');
  }
  if (searchBtn) searchBtn.addEventListener('click', e => { e.preventDefault(); doSearch(); });
  if (srch) srch.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });

  // Menu links with href="#" should not jump to the top
  document.querySelectorAll('.menu a[href="#"]').forEach(a =>
    a.addEventListener('click', e => e.preventDefault()));

  // ---------- Start ----------
  const session = read(SESSION_KEY, null);
  const existing = session && read(USERS_KEY, []).find(u => u.username === session.username);
  if (existing) showWelcome(existing.username); else show('login');
})();