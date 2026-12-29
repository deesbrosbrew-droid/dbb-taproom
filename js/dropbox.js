// Dropbox connection: OAuth with PKCE (no app secret on the tablet), long-lived refresh token.
window.DBX = (function () {
  const TOK = 'tp_dbx_token';
  const VER = 'tp_dbx_verifier';
  const redirectUri = () => location.origin + location.pathname;

  function b64url(bytes) { let s = ''; bytes.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  async function challenge(v) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)); return b64url(new Uint8Array(d)); }
  function load() { try { return JSON.parse(localStorage.getItem(TOK) || 'null'); } catch (e) { return null; } }
  function save(t) { localStorage.setItem(TOK, JSON.stringify(t)); }
  // Keep a short log of connection events so Settings can show what happened.
  function note(msg) { try { const l = JSON.parse(localStorage.getItem('tp_dbx_log') || '[]'); l.unshift({ at: Date.now(), msg }); localStorage.setItem('tp_dbx_log', JSON.stringify(l.slice(0, 10))); } catch (e) {} }

  async function connect(appKey) {
    const v = b64url(crypto.getRandomValues(new Uint8Array(48)));
    localStorage.setItem(VER, v);
    const u = new URL('https://www.dropbox.com/oauth2/authorize');
    u.search = new URLSearchParams({
      client_id: appKey, response_type: 'code', code_challenge: await challenge(v), code_challenge_method: 'S256',
      token_access_type: 'offline', redirect_uri: redirectUri(),
    }).toString();
    location.href = u.toString();
  }

  // Call on page load. Returns true if a sign-in just finished.
  async function handleRedirect(appKey) {
    const p = new URLSearchParams(location.search); const code = p.get('code');
    if (!code) return false;
    history.replaceState(null, '', redirectUri());
    const r = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, grant_type: 'authorization_code', client_id: appKey, code_verifier: localStorage.getItem(VER) || '', redirect_uri: redirectUri() }),
    });
    if (!r.ok) throw new Error('Dropbox sign-in failed: ' + await r.text());
    const j = await r.json();
    save({ refresh: j.refresh_token, access: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000, account: j.account_id, connectedAt: Date.now() });
    note('Connected');
    localStorage.removeItem(VER);
    return true;
  }

  async function token(appKey) {
    const t = load(); if (!t) throw new Error('Dropbox is not connected');
    if (t.access && t.exp > Date.now()) return t.access;
    const r = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: appKey }),
    });
    if (!r.ok) {
      const body = await r.text();
      // Dropbox revoked or expired the sign-in (password change, app removed in Dropbox settings, etc.)
      if (r.status === 400 || r.status === 401) { localStorage.removeItem(TOK); note('Dropbox sign-in was revoked or expired (' + body.slice(0, 120) + ')'); throw new Error('Dropbox needs to be reconnected. A manager can do it in Admin > Settings > Connect Dropbox.'); }
      throw new Error('Dropbox refresh failed: ' + body);
    }
    const j = await r.json();
    t.access = j.access_token; t.exp = Date.now() + (j.expires_in - 60) * 1000; save(t);
    return t.access;
  }
  // Team Dropbox accounts keep shared folders (like "/03 TAPROOM") in the team space root,
  // so every file call is pointed at the account's root namespace.
  async function rootHeader(appKey) {
    const t = load(); if (t && t.root) return { 'Dropbox-API-Path-Root': JSON.stringify({ '.tag': 'root', root: t.root }) };
    const r = await fetch('https://api.dropboxapi.com/2/users/get_current_account', { method: 'POST', headers: { Authorization: 'Bearer ' + await token(appKey) } });
    if (!r.ok) return {};
    const j = await r.json(); const root = j.root_info && j.root_info.root_namespace_id;
    if (!root) return {};
    const t2 = load(); t2.root = root; t2.name = j.name && j.name.display_name; save(t2);
    return { 'Dropbox-API-Path-Root': JSON.stringify({ '.tag': 'root', root }) };
  }
  // Dropbox-API-Arg must be plain ASCII
  const argHeader = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4));

  async function upload(appKey, path, blob, keepExisting) {
    const r = await fetch('https://content.dropboxapi.com/2/files/upload', {
      method: 'POST',
      headers: Object.assign({ Authorization: 'Bearer ' + await token(appKey), 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': argHeader(keepExisting ? { path, mode: 'add', autorename: true, mute: true } : { path, mode: 'overwrite', mute: true }) }, await rootHeader(appKey)),
      body: blob,
    });
    if (!r.ok) throw new Error('Upload failed (' + r.status + '): ' + await r.text());
    return r.json();
  }
  async function download(appKey, path) {
    const r = await fetch('https://content.dropboxapi.com/2/files/download', {
      method: 'POST', headers: Object.assign({ Authorization: 'Bearer ' + await token(appKey), 'Dropbox-API-Arg': argHeader({ path }) }, await rootHeader(appKey)),
    });
    if (r.status === 409) return null;
    if (!r.ok) throw new Error('Download failed (' + r.status + ')');
    return r.text();
  }
  return { connect, handleRedirect, upload, download, connected: () => !!load(), disconnect: () => { localStorage.removeItem(TOK); note('Disconnected from Settings'); }, note, log: () => { try { return JSON.parse(localStorage.getItem('tp_dbx_log') || '[]'); } catch (e) { return []; } }, info: () => load(), redirectUri };
})();
