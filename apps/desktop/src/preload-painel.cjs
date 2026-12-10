/**
 * The copy panel loaded inside the desktop window. The page already looks for `window.masterCopyDesktop`
 * (painel/resources/js/lib/desktop.js). This is that object, and the Copy / Editor switch on every panel page.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('masterCopyDesktop', {
  abrirEditor: () => ipcRenderer.invoke('desktop:superficie', { qual: 'editor' }),
  editar: (dados) => ipcRenderer.invoke('desktop:editar', dados ?? {}),
});

function csrf() {
  const m = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);
  return m ? decodeURIComponent(m[1]) : '';
}

let sincronizando = false;
let tinha = false;

async function sincronizar() {
  if (sincronizando) return;
  sincronizando = true;
  try {
    const r = await fetch('/desktop/sessao', { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' });
    if (!r.ok) {
      if (r.status === 401 || r.status === 419 || r.status === 403) {
        tinha = false;
        document.querySelector('[data-mc-superficie]')?.remove();
        await ipcRenderer.invoke('desktop:painel-saiu');
      }
      return;
    }
    const quem = await r.json();
    if (!quem?.usuario) {
      document.querySelector('[data-mc-superficie]')?.remove();
      await ipcRenderer.invoke('desktop:painel-saiu');
      return;
    }
    tinha = true;
    const precisa = await ipcRenderer.invoke('desktop:painel-precisa', { usuario: quem.usuario, equipe: quem.equipe ?? null });
    if (!precisa) {
      await ipcRenderer.invoke('desktop:painel-entrou');
      desenhar();
      return;
    }
    const posto = await fetch('/desktop/sessao', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': csrf(),
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ dispositivo: 'PC' }),
    });
    const j = posto.ok ? await posto.json().catch(() => null) : null;
    if (typeof j?.token !== 'string') {
      await ipcRenderer.invoke('desktop:painel-entrou');
      desenhar();
      return;
    }
    await ipcRenderer.invoke('desktop:painel-chave', {
      token: j.token, usuario: j.usuario, equipe: j.equipe, painel: location.origin,
    });
    await ipcRenderer.invoke('desktop:painel-entrou');
    desenhar();
  } catch { /* the login page is not JSON */ }
  finally { sincronizando = false; }
}

/** The same switch the editor shows. Skipped when the panel page already drew one. */
function desenhar() {
  if (document.querySelector('[data-mc-superficie]')) return;
  const bar = document.createElement('div');
  bar.setAttribute('data-mc-superficie', '');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Onde trabalhar');
  bar.style.cssText = 'position:fixed;z-index:2147483000;top:8px;left:50%;transform:translateX(-50%);display:flex;gap:2px;padding:2px;border-radius:8px;background:#1c1c1c;border:1px solid rgba(255,255,255,.14);box-shadow:0 8px 24px rgba(0,0,0,.28);font:600 12px/1 Inter,system-ui,sans-serif;';
  const botao = (rotulo, ligado, aoClicar) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = rotulo;
    b.setAttribute('aria-pressed', ligado ? 'true' : 'false');
    b.style.cssText = `border:0;border-radius:6px;padding:7px 14px;font:inherit;color:${ligado ? '#161226' : '#f2f2f2'};background:${ligado ? '#b3a8ff' : 'transparent'};cursor:${ligado ? 'default' : 'pointer'};`;
    if (aoClicar) b.addEventListener('click', aoClicar);
    return b;
  };
  bar.append(
    botao('Copy', true, null),
    botao('Editor', false, () => { void ipcRenderer.invoke('desktop:superficie', { qual: 'editor' }); }),
  );
  (document.body || document.documentElement).append(bar);
}

ipcRenderer.on('painel:sincronizar', () => { void sincronizar(); });
window.addEventListener('DOMContentLoaded', () => { void sincronizar(); });
