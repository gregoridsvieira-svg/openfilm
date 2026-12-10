// @ts-check
/**
 * Rotas do Master Copy, em /api/plugins/mastercopy/, enquanto o plugin está ligado.
 * O painel da equipe fica no servidor. A página só pede e mostra.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { arquivoLocal, caminhoDoLink, guardar, listar } from './acervo.mjs';
import { criarApi, ErroPainel } from './api.mjs';
import { aplicarFilme } from './aplicar.mjs';
import { estadoDe, gravarConexao, lerConexao, normalizarPainel } from './conexao.mjs';
import { garantirPastas, PASTAS } from './pastas.mjs';

const TIPOS = ['lipsync', 'audio', 'avatar', 'drive', 'geracao'];

function enviarLocal(res, req, arquivo) {
  const stat = fs.statSync(arquivo);
  const tipo = arquivo.endsWith('.mp3') || arquivo.endsWith('.wav') || arquivo.endsWith('.m4a') ? 'audio/mpeg'
    : arquivo.endsWith('.png') ? 'image/png' : arquivo.endsWith('.webp') ? 'image/webp'
      : arquivo.endsWith('.jpg') || arquivo.endsWith('.jpeg') ? 'image/jpeg' : 'video/mp4';
  const faixa = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (!faixa) {
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' });
    fs.createReadStream(arquivo).pipe(res);
    return;
  }
  const inicio = faixa[1] ? Number(faixa[1]) : 0;
  const fim = faixa[2] ? Number(faixa[2]) : stat.size - 1;
  if (inicio > fim || fim >= stat.size) {
    res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
    res.end();
    return;
  }
  res.writeHead(206, { 'Content-Type': tipo, 'Content-Length': fim - inicio + 1, 'Content-Range': `bytes ${inicio}-${fim}/${stat.size}`, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(arquivo, { start: inicio, end: fim }).pipe(res);
}

export default (studio) => {
  /* lida a cada pedido: entrar no painel dentro do app (preload-painel) grava a chave e já vale aqui */
  let conexao = lerConexao();
  const atual = () => (conexao = lerConexao());
  const api = criarApi(atual);
  const cache = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'mastercopy-openfilm', 'cache');
  void garantirPastas();

  const trazerParaLibrary = async (/** @type {{ tipo: string, id: number, nome?: string, hash?: string | null, arquivo: string }} */ item) => {
    if (!TIPOS.includes(item.tipo) || !Number.isInteger(item.id) || item.id <= 0) throw new studio.HttpError(400, 'Arquivo fora do painel.');
    if (item.arquivo !== `/api/desktop/arquivo/${item.tipo}/${item.id}`) throw new studio.HttpError(400, 'Arquivo fora do painel.');
    try { return await guardar(api, item); } catch (e) { falha(e); }
  };

  const falha = (/** @type {unknown} */ e) => {
    if (e instanceof ErroPainel && e.status === 401) conexao = gravarConexao({ token: null, usuario: null, equipe: null });
    if (e instanceof ErroPainel) throw new studio.HttpError(e.status, e.message);
    throw e;
  };

  const enviarCapa = async (/** @type {import('node:http').ServerResponse} */ res, /** @type {string} */ arquivo, /** @type {string} */ destino) => {
    try { await api.baixar(arquivo, destino); } catch (e) { falha(e); }
    const bytes = fs.readFileSync(destino);
    const png = bytes[0] === 0x89 && bytes[1] === 0x50;
    const webp = bytes[0] === 0x52 && bytes[1] === 0x49;
    res.writeHead(200, { 'Content-Type': png ? 'image/png' : webp ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'private, max-age=86400' });
    res.end(bytes);
  };

  return {
    'GET /estado': async () => {
      const base = estadoDe(atual());
      if (!atual().token) return base;
      try {
        const eu = await api.get('/api/desktop/eu');
        return { ...base, usuario: eu?.usuario?.nome ?? base.usuario, equipe: eu?.equipe?.nome ?? base.equipe, email: eu?.usuario?.email ?? null };
      } catch (e) {
        if (e instanceof ErroPainel && e.status === 401) {
          conexao = gravarConexao({ token: null, usuario: null, equipe: null });
          return estadoDe(conexao);
        }
        return base;
      }
    },

    'GET /modelos': async () => {
      if (!atual().token) throw new studio.HttpError(401, 'Conecte o painel.');
      try { return await api.get('/api/desktop/modelos'); } catch (e) { falha(e); }
    },

    'POST /conectar': async ({ req }) => {
      const corpo = await studio.readJson(req);
      conexao = gravarConexao({ painel: normalizarPainel(typeof corpo.painel === 'string' ? corpo.painel : conexao.painel) });
      try {
        const { dados } = await api.post('/api/desktop/conectar', { dispositivo: os.hostname().slice(0, 60) });
        return { codigo: dados.codigo, url: dados.url, intervalo: dados.intervalo };
      } catch (e) { falha(e); }
    },

    'POST /token': async ({ req }) => {
      const corpo = await studio.readJson(req);
      try {
        const { status, dados } = await api.post('/api/desktop/token', { codigo: String(corpo.codigo ?? '') });
        if (status === 200 && dados.token) conexao = gravarConexao({ token: dados.token, usuario: dados.usuario ?? null, equipe: dados.equipe ?? null });
        return { estado: dados.estado, ...estadoDe(conexao) };
      } catch (e) {
        if (e instanceof ErroPainel) return { estado: e.status === 410 ? 'expirado' : e.status === 403 ? 'negado' : 'erro', ...estadoDe(conexao) };
        throw e;
      }
    },

    'POST /sair': async () => {
      conexao = gravarConexao({ token: null, usuario: null, equipe: null });
      return estadoDe(conexao);
    },

    'GET /drive': async () => {
      if (!atual().token) throw new studio.HttpError(401, 'Conecte o painel.');
      try { return await api.get('/api/desktop/drive'); } catch (e) { falha(e); }
    },

    'GET /projects/:project/drive': async () => {
      if (!atual().token) throw new studio.HttpError(401, 'Conecte o painel.');
      try { return await api.get('/api/desktop/drive'); } catch (e) { falha(e); }
    },

    'GET /pastas': async () => {
      const raiz = await garantirPastas();
      return { raiz, pastas: PASTAS };
    },

    'GET /acervo': async () => ({ itens: await listar() }),

    'POST /acervo': async ({ req }) => {
      const corpo = await studio.readJson(req);
      const guardado = await trazerParaLibrary({
        tipo: String(corpo.tipo ?? ''), id: Number(corpo.id), nome: String(corpo.nome ?? ''), hash: corpo.hash ? String(corpo.hash) : null, arquivo: String(corpo.arquivo ?? ''),
      });
      return guardado;
    },

    'GET /acervo/:tipo/:id': async ({ params, req, res }) => {
      const local = await arquivoLocal(String(params.tipo), Number(params.id));
      if (!local) throw new studio.HttpError(404, 'Esse arquivo ainda não está no PC.');
      enviarLocal(res, req, local.caminho);
    },

    'POST /projects/:project/pacote': async ({ url }) => {
      const lipsync = url.searchParams.get('lipsync_id') ?? '';
      let dados;
      try { dados = await api.get('/api/desktop/recomendadas', { lipsync_id: lipsync, limite: '12' }); } catch (e) { falha(e); }
      const itens = [...(dados?.midias ?? []), ...(dados?.sons ?? [])];
      let baixados = 0; let prontos = 0; let novos = 0;
      for (const item of itens) {
        const arquivo = String(item.arquivo ?? '');
        const m = /^\/api\/desktop\/arquivo\/(drive|audio|lipsync|avatar|geracao)\/(\d+)$/.exec(arquivo);
        if (!m) continue;
        const guardado = await trazerParaLibrary({ tipo: m[1], id: Number(m[2]), nome: item.nome_arquivo || item.nome, hash: item.hash ?? null, arquivo });
        if (guardado?.acao === 'baixado') baixados += 1;
        else if (guardado?.acao === 'novo') novos += 1;
        else prontos += 1;
      }
      return { baixados, prontos, novos };
    },

    'GET /projects/:project/lipsyncs': async ({ url }) => {
      try { return await api.get('/api/desktop/lipsyncs', { q: url.searchParams.get('q') ?? '' }); } catch (e) { falha(e); }
    },
    'GET /projects/:project/midias': async ({ url }) => {
      try {
        const params = { q: url.searchParams.get('q') ?? '', tipo: url.searchParams.get('tipo') ?? '' };
        const lipsync = url.searchParams.get('lipsync_id');
        if (lipsync) params.lipsync_id = lipsync;
        return await api.get('/api/desktop/midias', params);
      } catch (e) { falha(e); }
    },

    /** A capa da mídia do acervo. A página pede daqui; a chave do painel não vai para o navegador. */
    'GET /projects/:project/miniatura/:id': async ({ params, res }) => {
      const id = Number(params.id);
      if (!Number.isInteger(id) || id <= 0) throw new studio.HttpError(400, 'Mídia inválida.');
      await enviarCapa(res, `/api/desktop/arquivo/miniatura/${id}`, path.join(cache, `miniatura-${id}`));
    },

    /** Capa da fala pronta ou da peça usada como padrão. */
    'GET /projects/:project/capa/:tipo/:id': async ({ params, res }) => {
      const tipo = params.tipo === 'fala' ? 'fala-capa' : params.tipo === 'peca' ? 'peca-capa' : '';
      const id = Number(params.id);
      if (!tipo || !Number.isInteger(id) || id <= 0) throw new studio.HttpError(404, 'Capa inválida.');
      await enviarCapa(res, `/api/desktop/arquivo/${tipo}/${id}`, path.join(cache, `${tipo}-${id}`));
    },

    'POST /projects/:project/trazer': async ({ req, params }) => {
      const corpo = await studio.readJson(req);
      const arquivo = String(corpo.arquivo ?? '');
      const m = /^\/api\/desktop\/arquivo\/(drive|geracao|lipsync|audio|avatar)\/(\d+)$/.exec(arquivo);
      if (!m) throw new studio.HttpError(400, 'Arquivo fora do painel.');
      const guardado = await trazerParaLibrary({ tipo: m[1], id: Number(m[2]), nome: String(corpo.nome ?? ''), hash: corpo.hash ? String(corpo.hash) : null, arquivo });
      const projeto = await studio.project(params.project);
      const pasta = path.join(projeto.path, 'assets');
      fs.mkdirSync(pasta, { recursive: true });
      const nome = path.basename(guardado.caminho);
      let destino = path.join(pasta, nome);
      if (fs.existsSync(destino) && path.resolve(destino) !== path.resolve(guardado.caminho)) {
        const ext = path.extname(nome);
        destino = path.join(pasta, `${path.basename(nome, ext)}-${Date.now()}${ext}`);
      }
      if (path.resolve(destino) !== path.resolve(guardado.caminho)) fs.copyFileSync(guardado.caminho, destino);
      return { ok: true, nome: path.basename(destino), acao: guardado.acao, novo: guardado.acao === 'novo' };
    },

    'POST /projects/:project/geracoes': async ({ req }) => {
      const corpo = await studio.readJson(req);
      try {
        const { status, dados } = await api.post('/api/desktop/geracoes', {
          tipo: corpo.tipo === 'video' ? 'video' : 'imagem',
          prompt: String(corpo.prompt ?? '').slice(0, 2000),
          proporcao: corpo.proporcao ?? '9:16',
          segundos: corpo.segundos,
        });
        return { status, ...dados };
      } catch (e) { falha(e); }
    },

    'GET /projects/:project/geracoes/:id': async ({ params }) => {
      try {
        const dados = await api.get(`/api/desktop/geracoes/${Number(params.id)}`);
        if (dados?.estado === 'pronta' && dados.arquivo) {
          const guardado = await trazerParaLibrary({ tipo: 'geracao', id: Number(params.id), nome: dados.nome_arquivo, hash: dados.hash ?? null, arquivo: dados.arquivo });
          return { ...dados, local: guardado.relativo, acao: guardado.acao };
        }
        return dados;
      } catch (e) { falha(e); }
    },
    'GET /projects/:project/sons': async () => {
      try { return await api.get('/api/desktop/sons'); } catch (e) { falha(e); }
    },
    'GET /projects/:project/referencias': async ({ url }) => {
      try { return await api.get('/api/desktop/referencias', { lipsync_id: url.searchParams.get('lipsync_id') ?? '', nicho_id: url.searchParams.get('nicho_id') ?? '' }); } catch (e) { falha(e); }
    },

    'POST /projects/:project/referencias': async ({ req, url }) => {
      const nome = String(url.searchParams.get('nome') ?? 'referencia.mp4').replace(/[^\w.-]+/g, '-').slice(-80) || 'referencia.mp4';
      fs.mkdirSync(cache, { recursive: true });
      const tmp = path.join(cache, `ref-${Date.now()}-${nome}`);
      const saida = fs.createWriteStream(tmp);
      let tamanho = 0;
      try {
        for await (const pedaco of req) {
          tamanho += pedaco.length;
          if (tamanho > 200 << 20) throw new studio.HttpError(413, 'O vídeo passa de 200 MB.');
          if (!saida.write(pedaco)) await new Promise((resolve) => saida.once('drain', resolve));
        }
        await new Promise((resolve, reject) => saida.end((erro) => (erro ? reject(erro) : resolve())));
        if (!tamanho) throw new studio.HttpError(400, 'Escolha um vídeo.');
        return await api.enviarArquivo('/api/desktop/referencias', tmp, { lipsync_id: String(Number(url.searchParams.get('lipsync_id'))) });
      } catch (e) { falha(e); } finally { saida.destroy(); fs.rmSync(tmp, { force: true }); }
    },

    'DELETE /projects/:project/referencias': async ({ url }) => {
      try {
        return await api.del('/api/desktop/referencias', { lipsync_id: Number(url.searchParams.get('lipsync_id')), ref: url.searchParams.get('ref') ?? '' });
      } catch (e) { falha(e); }
    },

    'POST /projects/:project/montagens': async ({ req }) => {
      const corpo = await studio.readJson(req);
      try {
        const { status, dados } = await api.post('/api/desktop/montagens', corpo);
        return { status, ...dados };
      } catch (e) { falha(e); }
    },

    'GET /projects/:project/montagens/:id': async ({ params }) => {
      try { return await api.get(`/api/desktop/montagens/${Number(params.id)}`); } catch (e) { falha(e); }
    },

    'POST /projects/:project/aplicar': async ({ req, params }) => {
      const corpo = await studio.readJson(req);
      try {
        const m = await api.get(`/api/desktop/montagens/${Number(corpo.id)}`);
        if (!m?.pronta || !m.plano) throw new studio.HttpError(409, 'A edição ainda não está pronta no painel.');
        const projeto = await studio.project(params.project);
        const baixar = async (/** @type {string} */ arquivo, /** @type {string} */ nome) => {
          const ja = await caminhoDoLink(arquivo);
          if (ja) return ja;
          const m = /^\/api\/desktop\/arquivo\/(lipsync|audio|avatar|drive|geracao)\/(\d+)$/.exec(arquivo);
          if (!m) return api.baixar(arquivo, path.join(cache, nome));
          const guardado = await trazerParaLibrary({ tipo: m[1], id: Number(m[2]), nome, arquivo });
          return guardado.caminho;
        };
        const feito = await aplicarFilme(m.plano, { baixar, pasta: projeto.path });
        studio.emit(projeto.path, { changed: 'film.html' });
        return feito;
      } catch (e) { falha(e); }
    },
  };
};
