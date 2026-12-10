/**
 * The copy panel inside the desktop window, and the switch between it and the editor.
 * The panel page already calls `masterCopyDesktop.abrirEditor()` and `editar()`. This holds the page.
 * Reads no Electron module, so `node --test` can use the choice of when a new key is needed.
 */
import { gravarConexao, lerConexao, normalizarPainel } from '../../../plugins/mastercopy/conexao.mjs';

/** The key on disk against the person now signed in on the panel page. */
export function chavePrecisa(quem) {
  return precisaChave(lerConexao(), quem);
}

/** A new device key is needed when this computer has none, or the person or the team on the panel changed. */
export function precisaChave(conexao, quem) {
  if (!quem?.usuario) return false;
  if (!conexao?.token) return true;
  return conexao.usuario !== quem.usuario || (conexao.equipe ?? null) !== (quem.equipe ?? null);
}

/** Where the copy panel opens: the panel this computer already uses, on the Copy page. */
export function enderecoDoPainel(conexao = lerConexao()) {
  return `${normalizarPainel(conexao?.painel)}/anuncios`;
}

/**
 * The panel view. `show` raises it or hides it. The window's own pages stay underneath.
 * @param {{ WebContentsView: typeof import('electron').WebContentsView, openExternal: (url: string) => void, preload: string, log?: (line: string) => void }} o
 */
export function createPainel(o) {
  /** @type {'editor' | 'painel'} */
  let mode = 'painel';
  /** @type {import('electron').WebContentsView | null} */
  let view = null;
  /** @type {import('electron').BaseWindow | null} */
  let win = null;

  const origem = () => {
    try { return new URL(lerConexao().painel).origin; } catch { return ''; }
  };
  const doPainel = (/** @type {string} */ url) => {
    try { return new URL(url).origin === origem(); } catch { return false; }
  };
  /** The Google sign-in stays in this page, so the panel session that comes back is the one already open here. */
  const doGoogle = (/** @type {string} */ url) => {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && ['accounts.google.com', 'oauth2.googleapis.com', 'www.googleapis.com', 'apis.google.com'].includes(u.hostname);
    } catch { return false; }
  };

  function attach(/** @type {import('electron').BaseWindow} */ window) {
    win = window;
    view = new o.WebContentsView({
      webPreferences: {
        preload: o.preload,
        partition: 'persist:mastercopy-painel',
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: true,
      },
    });
    view.setBackgroundColor('#141414');
    view.setVisible(false);
    const ua = view.webContents.getUserAgent();
    if (!ua.includes('MasterCopyDesktop')) view.webContents.setUserAgent(`${ua} MasterCopyDesktop`);
    win.contentView.addChildView(view);
    view.webContents.setWindowOpenHandler(({ url }) => {
      if (doPainel(url) || doGoogle(url)) { void view.webContents.loadURL(url); }
      else if (/^https?:/i.test(url)) void o.openExternal(url);
      return { action: 'deny' };
    });
    view.webContents.on('will-navigate', (event, url) => {
      if (doPainel(url) || doGoogle(url)) return;
      event.preventDefault();
      if (/^https?:/i.test(url)) void o.openExternal(url);
    });
    view.webContents.on('did-finish-load', () => view?.webContents.send('painel:sincronizar'));
    view.webContents.on('did-navigate-in-page', () => view?.webContents.send('painel:sincronizar'));
    view.webContents.on('did-fail-load', (_event, code, description, url, mainFrame) => {
      if (mainFrame && code !== -3) o.log?.(`painel: ${description} (${code}) ${url}\n`);
    });
    void view.webContents.loadURL(enderecoDoPainel());
    show('painel');
  }

  function bounds() {
    if (!win || !view || win.isDestroyed?.()) return;
    const { width, height } = win.getContentBounds();
    view.setBounds({ x: 0, y: 0, width, height });
  }

  /** Open a page of the panel that is already signed in. Only a path on that site. */
  function abrir(/** @type {string} */ caminho) {
    if (!view || !caminho.startsWith('/') || caminho.startsWith('//') || caminho.includes('://')) return;
    const url = `${origem()}${caminho}`;
    if (!doPainel(url)) return;
    show('painel');
    void view.webContents.loadURL(url);
  }

  /** @param {'editor' | 'painel'} qual */
  function show(qual) {
    mode = qual === 'painel' ? 'painel' : 'editor';
    if (!view || !win) return mode;
    bounds();
    if (mode === 'painel') {
      view.setVisible(true);
      /* already a child from attach: removing and adding puts this page above the editor */
      try { win.contentView.removeChildView(view); } catch { /* not attached yet */ }
      win.contentView.addChildView(view);
      view.webContents.focus();
    } else view.setVisible(false);
    return mode;
  }

  return {
    attach, bounds, show, abrir,
    mode: () => mode,
    contents: () => view?.webContents ?? null,
  };
}

/** O pedido que o botão Editor do painel escreve no chat do editor (null: só abre o editor). */
export function pedidoDeEdicao(dados) {
  const fala = Number(dados?.lipsync_id);
  if (Number.isInteger(fala) && fala > 0) return `Monte a edição da fala ${fala} com o Master Copy.`;
  const criativo = Number(dados?.criativo_id);
  if (!Number.isInteger(criativo) || criativo <= 0) return null;
  const nome = typeof dados?.codigo === 'string' ? dados.codigo : dados?.titulo;
  const codigo = typeof nome === 'string' && /^[\w .#\[\]-]{1,40}$/.test(nome) ? ` (${nome})` : '';
  return `Monte a edição do criativo ${criativo}${codigo} com o Master Copy.`;
}

export function guardarChave(dados) {
  if (typeof dados?.token !== 'string' || dados.token.length < 20) return false;
  gravarConexao({
    painel: normalizarPainel(dados.painel),
    token: dados.token,
    usuario: typeof dados.usuario === 'string' ? dados.usuario : null,
    equipe: typeof dados.equipe === 'string' ? dados.equipe : null,
  });
  return true;
}

export function esquecerChave() {
  gravarConexao({ token: null, usuario: null, equipe: null });
}
