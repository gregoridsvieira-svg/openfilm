// @ts-check
/**
 * Rotas do Master Copy, em /api/plugins/mastercopy/, enquanto o plugin está ligado.
 * O painel da equipe fica no servidor. A página só pede e mostra.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarApi, ErroPainel } from './api.mjs';
import { aplicarFilme } from './aplicar.mjs';
import { estadoDe, gravarConexao, lerConexao, normalizarPainel } from './conexao.mjs';

export default (studio) => {
  let conexao = lerConexao();
  const api = criarApi(() => conexao);
  const cache = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'mastercopy-openfilm', 'cache');

  const falha = (/** @type {unknown} */ e) => {
    if (e instanceof ErroPainel && e.status === 401) conexao = gravarConexao({ token: null, usuario: null, equipe: null });
    if (e instanceof ErroPainel) throw new studio.HttpError(e.status, e.message);
    throw e;
  };

  return {
    'GET /estado': async () => estadoDe(conexao),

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

    'GET /projects/:project/lipsyncs': async ({ url }) => {
      try { return await api.get('/api/desktop/lipsyncs', { q: url.searchParams.get('q') ?? '' }); } catch (e) { falha(e); }
    },
    'GET /projects/:project/midias': async ({ url }) => {
      try { return await api.get('/api/desktop/midias', { q: url.searchParams.get('q') ?? '' }); } catch (e) { falha(e); }
    },
    'GET /projects/:project/sons': async () => {
      try { return await api.get('/api/desktop/sons'); } catch (e) { falha(e); }
    },
    'GET /projects/:project/referencias': async ({ url }) => {
      try { return await api.get('/api/desktop/referencias', { lipsync_id: url.searchParams.get('lipsync_id') ?? '' }); } catch (e) { falha(e); }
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
        const baixar = (/** @type {string} */ arquivo, /** @type {string} */ nome) => api.baixar(arquivo, path.join(cache, nome));
        const feito = await aplicarFilme(m.plano, { baixar, pasta: projeto.path });
        studio.emit(projeto.path, { changed: 'film.html' });
        return feito;
      } catch (e) { falha(e); }
    },
  };
};
