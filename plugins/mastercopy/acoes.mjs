// @ts-check
/**
 * O que o agente do chat pede ao Master Copy (plugin.json `actions`): as falas prontas, o contexto de edição de uma
 * delas, as mídias e os sons do acervo, e trazer arquivos para o projeto. Ele mesmo escreve o film.html, passo a
 * passo, e o Studio mostra cada passo enquanto acontece.
 *
 * A conexão é lida a cada pedido: entrar no painel dentro do app já vale aqui, sem reiniciar.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardar } from './acervo.mjs';
import { criarApi, ErroPainel } from './api.mjs';
import { lerConexao } from './conexao.mjs';
import { guardarInstrucoes, instrucoesGuardadas } from './manual.mjs';

/** @typedef {{ project: string | null, cwd: string, say: (line: string) => void }} Contexto */
/** @typedef {{ ok: boolean, lines: string[], data?: unknown, usage?: boolean }} Resposta */

const TIPOS = /** @type {const} */ (['lipsync', 'audio', 'avatar', 'drive', 'geracao']);
const SEM_CONEXAO = 'O app não está conectado ao painel. Peça para a pessoa entrar no painel (botão Copy, no alto) e tente de novo.';

const api = () => criarApi(lerConexao);
const PAGINAS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'paginas');

/**
 * O kit do time no projeto: as páginas de texto e flash na raiz (o film.html as usa por nome), e `mc/` com o GSAP e
 * os modelos de motion. Os modelos são do plugin e se atualizam; o agente copia um para `motion/` antes de mudar.
 */
export function kitNoProjeto(/** @type {string} */ pasta) {
  const postas = [];
  for (const nome of fs.existsSync(PAGINAS) ? fs.readdirSync(PAGINAS) : []) {
    if (!nome.endsWith('.html')) continue;
    const destino = path.join(pasta, nome);
    if (!fs.existsSync(destino)) { fs.copyFileSync(path.join(PAGINAS, nome), destino); postas.push(nome); }
  }
  const mc = path.join(PAGINAS, 'mc');
  if (fs.existsSync(mc)) {
    /* o projeto Remotion e os modelos do HyperFrames entram pelas ações próprias, não pelo kit */
    fs.cpSync(mc, path.join(pasta, 'mc'), { recursive: true, force: true, filter: (src) => !/[\\/](remotion|hyperframes)([\\/]|$)/.test(path.relative(mc, src) ? `/${path.relative(mc, src)}` : '') });
    postas.push('mc/');
  }
  return postas;
}
const paginasNoProjeto = kitNoProjeto;

/** Põe o kit de motion e as páginas do time no projeto aberto. */
export async function kit(/** @type {Record<string, never>} */ _input, /** @type {Contexto} */ c) {
  try {
    const pasta = projetoDe(c);
    kitNoProjeto(pasta);
    const modelos = fs.readdirSync(path.join(pasta, 'mc', 'modelos')).filter((n) => n.endsWith('.html'));
    return { ok: true, lines: ['No projeto: mc-texto.html, mc-flash.html e mc/ (gsap.min.js e os modelos de motion).', `Modelos: ${modelos.map((m) => `mc/modelos/${m}`).join(', ')}`, 'Copie um modelo para motion/<nome>.html, mude só o bloco P e ponha no film.html (skill mastercopy-motion).'], data: { modelos } };
  } catch (e) { return erro(e); }
}

/**
 * Manda um vídeo de referência para o painel, como padrão do nicho da fala. Sai do computador: só quando a pessoa pede.
 * @param {{ arquivo: string, fala: number }} input @param {Contexto} c
 */
export async function ensinar(input, c) {
  if (!conectado()) return { ok: false, lines: [SEM_CONEXAO] };
  try {
    const pasta = projetoDe(c);
    const arquivo = path.isAbsolute(String(input.arquivo ?? '')) ? String(input.arquivo) : path.resolve(pasta, String(input.arquivo ?? ''));
    if (!fs.existsSync(arquivo)) return { ok: false, usage: true, lines: [`Não achei ${input.arquivo}.`] };
    if (fs.statSync(arquivo).size > 200 << 20) return { ok: false, lines: ['O vídeo passa de 200 MB: o painel não recebe.'] };
    const r = await api().enviarArquivo('/api/desktop/referencias', arquivo, { lipsync_id: String(Number(input.fala)) });
    return { ok: true, lines: [`Enviado ao painel como referência do nicho da fala ${input.fala}. O painel decupa e ela entra na partitura${r?.prontas != null ? ` (${r.prontas} prontas)` : ''}.`], data: r };
  } catch (e) { return erro(e); }
}

const conectado = () => !!lerConexao().token;
const t = (/** @type {unknown} */ v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const seg = (/** @type {unknown} */ v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? `${Number(Number(v).toFixed(1))} s` : null);

/** @param {unknown} e @returns {Resposta} */
function erro(e) {
  if (e instanceof ErroPainel) return { ok: false, lines: [e.status === 401 ? SEM_CONEXAO : e.message] };
  return { ok: false, lines: [e instanceof Error ? e.message : String(e)] };
}

/** A pasta do projeto onde o agente trabalha. */
function projetoDe(/** @type {Contexto} */ c) {
  const p = c.project || c.cwd;
  if (!p || !fs.existsSync(p)) throw new Error('Abra um projeto no editor antes: o Master Copy grava dentro dele.');
  return p;
}

/* ── falas ───────────────────────────────────────────────────────────── */

/** As falas prontas (lip syncs) do painel, as mais novas primeiro. */
export async function falas(/** @type {{ busca?: string }} */ input) {
  if (!conectado()) return { ok: false, lines: [SEM_CONEXAO] };
  try {
    const r = await api().get('/api/desktop/lipsyncs', { q: t(input.busca, 80) });
    const itens = Array.isArray(r?.itens) ? r.itens : [];
    if (!itens.length) return { ok: true, lines: ['Nenhuma fala pronta no painel' + (input.busca ? ` com "${input.busca}".` : '.')], data: [] };
    const lines = itens.slice(0, 25).map((/** @type {any} */ f) => {
      const c = f.criativo;
      const quem = c ? [c.codigo, c.oferta, c.avatar].filter(Boolean).join(' · ') : 'sem criativo';
      return `- fala ${f.id} (${quem}${seg(f.duracao) ? ` · ${seg(f.duracao)}` : ''}): "${t(f.texto, 110)}"`;
    });
    return { ok: true, lines: ['Falas prontas no painel (use o número em mastercopy contexto):', ...lines], data: itens };
  } catch (e) { return erro(e); }
}

/* ── contexto ────────────────────────────────────────────────────────── */

/** Procura a fala na lista do painel (o painel antigo não tem a rota da edição). */
async function acharFala(/** @type {number | null} */ fala, /** @type {number | null} */ criativo) {
  for (let pagina = 1; pagina <= 4; pagina += 1) {
    const r = await api().get('/api/desktop/lipsyncs', { pagina });
    const achada = (r?.itens ?? []).find((/** @type {any} */ f) => (fala && f.id === fala) || (criativo && f.criativo?.id === criativo));
    if (achada) return achada;
    if (!r?.paginas || pagina >= r.paginas) break;
  }
  return null;
}

/** O contexto montado com as rotas que o painel já tinha, sem o briefing da peça. */
async function contextoAntigo(/** @type {number | null} */ fala, /** @type {number | null} */ criativo) {
  const f = await acharFala(fala, criativo);
  if (!f) throw new ErroPainel(`Não achei a ${fala ? `fala ${fala}` : `criativo ${criativo}`} entre as falas prontas do painel.`, 404);
  const [refs, recs] = await Promise.all([
    api().get('/api/desktop/referencias', { lipsync_id: f.id }).catch(() => null),
    api().get('/api/desktop/recomendadas', { lipsync_id: f.id, limite: 24 }).catch(() => null),
  ]);
  const c = f.criativo;
  const dec = c?.decupagem;
  return {
    fala: { id: f.id, texto: f.texto, duracao: f.duracao ?? null, arquivo: f.arquivo, nome: f.nome, hash: f.hash ?? null },
    criativo: c ?? null,
    copy: f.texto,
    contexto: dec?.antes && dec?.depois ? `Áudio já decupado antes do lip sync (${dec.ritmo ?? 'decupado'}): ${dec.antes} s → ${dec.depois} s. O rosto já está numa tomada contínua; não reabra o silêncio que saiu.` : null,
    nicho: refs?.nicho ?? null,
    formato: '9x16',
    briefing: null,
    referencias: refs,
    medido: refs?.medido ?? null,
    midias: recs?.midias ?? [],
    sons: recs?.sons ?? [],
    instrucoes: null,
  };
}

/** Linhas curtas de uma mídia do acervo, para o agente escolher e trazer. */
function linhaMidia(/** @type {any} */ m) {
  const f = m.ficha && typeof m.ficha === 'object' ? m.ficha : {};
  const papeis = (m.papeis ?? f.papeis ?? []).slice(0, 3).join(', ');
  const sobre = [t(m.resumo ?? f.resumo, 140), papeis && `papel: ${papeis}`, f.uso && `uso: ${t(f.uso, 60)}`, m.porque && `por quê: ${t(m.porque, 80)}`].filter(Boolean).join(' · ');
  return `- drive ${m.id} · ${m.tipo === 'imagem' ? 'imagem' : `vídeo${seg(m.duracao) ? ` ${seg(m.duracao)}` : ''}`}${m.orientacao ? ` ${m.orientacao}` : ''} · ${t(m.nome_arquivo ?? m.nome, 60)}${sobre ? ` — ${sobre}` : ''}`;
}

function linhaSom(/** @type {any} */ s) {
  const id = String(s.ref ?? '').replace(/^drive:/, '');
  return `- drive ${id} · ${s.categoria === 'trilha' ? 'trilha' : 'efeito'}${s.tipo ? ` (${t(s.tipo, 30)})` : ''} · ${t(s.nome, 60)}${seg(s.duracao) ? ` · ${seg(s.duracao)}` : ''}`;
}

/** As tomadas das referências do nicho (a partitura): o jeito de editar que já funcionou. */
function linhasReferencias(/** @type {any} */ refs) {
  const itens = Array.isArray(refs?.itens) ? refs.itens : [];
  const out = [];
  for (const r of itens.slice(0, 8)) {
    if (r.estado && !['pronta', 'aprendida', 'painel'].includes(String(r.estado))) continue;
    const cab = `- ${t(r.nome ?? r.ref, 60)}${r.resultado ? ` · ${t(r.resultado, 24)}` : ''}${r.vencedora ? ' · vencedora' : ''}${r.imitar === false ? ' · NÃO imite este jeito' : ''}${r.frase ? ` · ${t(r.frase, 100)}` : ''}`;
    out.push(cab);
    for (const tm of (Array.isArray(r.tomadas) ? r.tomadas : []).slice(0, 14)) {
      out.push(`  · ${Number(tm.de ?? 0).toFixed(1)}–${Number(tm.ate ?? 0).toFixed(1)} s ${[tm.tipo, tm.modo, tm.mostra && `mostra ${t(tm.mostra, 60)}`, tm.gatilho && `na fala "${t(tm.gatilho, 40)}"`].filter(Boolean).join(' · ')}`);
    }
  }
  return out;
}

function linhasMedido(/** @type {any} */ m) {
  if (!m || typeof m !== 'object') return [];
  const out = [];
  if (typeof m.brain === 'string' && m.brain.trim()) out.push(t(m.brain, 1500));
  for (const a of (Array.isArray(m.frequencia) ? m.frequencia : []).slice(0, 8)) {
    out.push(`- ${t(a.rotulo, 30)}: ${(a.valores ?? []).slice(0, 3).map((/** @type {any} */ v) => `${t(v.rotulo, 30)} ${v.v_pct}% dos vencedores × ${v.p_pct}% dos que não validaram`).join(' · ')}`);
  }
  for (const [lista, sinal] of /** @type {const} */ ([['a_favor', 'a favor'], ['contra', 'contra']])) {
    for (const x of (Array.isArray(m[lista]) ? m[lista] : []).slice(0, 5)) out.push(`- traço ${sinal}: ${t(x.atributo, 30)} = ${t(x.valor, 30)}${x.indicio ? ' (indício: hipótese)' : ''}`);
  }
  return out;
}

function linhasBriefing(/** @type {any} */ b) {
  if (!b || typeof b !== 'object') return [];
  const out = [];
  for (const k of ['formato', 'porta_voz', 'ritmo', 'tom', 'legenda', 'trilha']) if (b[k]) out.push(`- ${k.replace(/_/g, ' ')}: ${t(typeof b[k] === 'object' ? JSON.stringify(b[k]) : b[k], 200)}`);
  (Array.isArray(b.momentos) ? b.momentos : []).slice(0, 40).forEach((/** @type {any} */ m, /** @type {number} */ i) => {
    const ins = m?.insert && typeof m.insert === 'object' ? m.insert : null;
    out.push(`${i + 1}. ${m?.etapa ? `[${t(m.etapa, 12)}] ` : ''}"${t(m?.fala, 150)}"${m?.tela ? ` → tela: ${t(m.tela, 20)}` : ''}${m?.o_que_aparece ? `; aparece: ${t(m.o_que_aparece, 140)}` : ''}${m?.texto_tela ? `; texto na tela: "${t(m.texto_tela, 70)}"` : ''}${m?.efeito ? `; efeito: ${t(m.efeito, 90)}` : ''}${ins ? `; INSERT: ${t(ins.descricao, 120)}` : ''}`);
  });
  return out;
}

/** O contexto como o agente lê: curto, na ordem em que ele usa. */
export function textoDoContexto(/** @type {any} */ ctx, /** @type {{ versao: string, manual: string, origem: string }} */ inst) {
  const f = ctx.fala;
  const c = ctx.criativo;
  const L = [];
  L.push(`# Edição da fala ${f.id}${c?.codigo ? ` · criativo ${c.codigo}` : ''}`);
  L.push(`Formato: ${ctx.formato === '4x5' ? '1080×1350 (4:5)' : ctx.formato === '1x1' ? '1080×1080 (1:1)' : '1080×1920 (9:16)'}${ctx.nicho?.nome ? ` · nicho ${ctx.nicho.nome}` : ''}${c?.oferta ? ` · oferta ${c.oferta}` : ''}${c?.avatar ? ` · avatar ${c.avatar}` : ''}${seg(f.duracao) ? ` · ${seg(f.duracao)}` : ''}`);
  L.push(`Trazer a fala: mastercopy trazer com {"tipo":"lipsync","id":${f.id}}`);
  L.push('', '## Copy', t(ctx.copy, 6000));
  /* o painel manda a copy junto do aviso de decupagem: aqui só o que a copy ainda não disse */
  const extra = String(ctx.contexto ?? '').replace(String(ctx.copy ?? '').trim(), '').trim();
  if (extra) L.push('', t(extra, 600));
  const b = linhasBriefing(ctx.briefing);
  if (b.length) L.push('', '## Briefing de edição desta peça (vale mais que o padrão do nicho; a fala real manda nos tempos)', ...b);
  const r = linhasReferencias(ctx.referencias);
  if (r.length) L.push('', '## Referências do nicho (partitura: imite o jeito, nunca o assunto)', ...r);
  const m = linhasMedido(ctx.medido);
  if (m.length) L.push('', '## Resultado medido do nicho (puxe para o jeito dos vencedores; "indício" é hipótese)', ...m);
  const mid = (ctx.midias ?? []).slice(0, 24);
  if (mid.length) L.push('', '## Mídias sugeridas para esta copy (fichadas no painel)', ...mid.map(linhaMidia));
  const sons = (ctx.sons ?? []).slice(0, 12);
  if (sons.length) L.push('', '## Sons sugeridos', ...sons.map(linhaSom));
  L.push('', `## Instruções do time (versão ${inst.origem === 'painel' ? inst.versao : 'de fábrica'})`, inst.manual);
  return L.join('\n');
}

/**
 * Tudo que a edição de uma fala precisa: a copy, o briefing, a partitura do nicho, o resultado medido, as mídias e
 * os sons sugeridos e as instruções do time. Grava em .mastercopy/ no projeto para o agente reler.
 */
export async function contexto(/** @type {{ fala?: number, criativo?: number }} */ input, /** @type {Contexto} */ c) {
  if (!conectado()) return { ok: false, lines: [SEM_CONEXAO] };
  const fala = Number(input.fala) || null;
  const criativo = Number(input.criativo) || null;
  if (!fala && !criativo) return { ok: false, usage: true, lines: ['Diga a fala (número de mastercopy falas) ou o criativo.'] };
  try {
    const pasta = projetoDe(c);
    let ctx;
    try {
      ctx = await api().get('/api/desktop/edicao', { lipsync_id: fala ?? '', criativo_id: criativo ?? '' });
    } catch (e) {
      /* o painel ainda sem a rota da edição: monta com as que já existiam */
      if (!(e instanceof ErroPainel) || (e.status !== 404 && e.status !== 405)) throw e;
      ctx = await contextoAntigo(fala, criativo);
    }
    if (!ctx?.fala?.id) throw new Error('O painel não mandou a fala.');
    const inst = ctx.instrucoes ? guardarInstrucoes(ctx.instrucoes) : instrucoesGuardadas();
    const texto = textoDoContexto(ctx, inst);
    const dir = path.join(pasta, '.mastercopy');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `fala-${ctx.fala.id}.md`), texto);
    fs.writeFileSync(path.join(dir, `fala-${ctx.fala.id}.json`), JSON.stringify(ctx, null, 1));
    paginasNoProjeto(pasta);
    return { ok: true, lines: [texto, '', `(Guardado em .mastercopy/fala-${ctx.fala.id}.md para reler.)`], data: ctx };
  } catch (e) { return erro(e); }
}

/* ── mídias e sons ───────────────────────────────────────────────────── */

/** Busca no acervo fichado do painel (b-roll, imagens). Com a fala, ordena pelo que a copy pede. */
export async function midias(/** @type {{ busca?: string, tipo?: string, fala?: number }} */ input) {
  if (!conectado()) return { ok: false, lines: [SEM_CONEXAO] };
  try {
    const r = await api().get('/api/desktop/midias', { q: t(input.busca, 120), tipo: input.tipo === 'imagem' || input.tipo === 'video' ? input.tipo : '', lipsync_id: Number(input.fala) || '' });
    const itens = Array.isArray(r?.itens) ? r.itens : [];
    if (!itens.length) return { ok: true, lines: ['Nada no acervo com essa busca. Tente outras palavras (em português, como a ficha descreve a cena).'], data: [] };
    return { ok: true, lines: [`${itens.length} mídias do acervo${r.ordenadas ? ', na ordem do que esta copy pede' : ''}:`, ...itens.slice(0, 30).map(linhaMidia)], data: itens };
  } catch (e) { return erro(e); }
}

/** Efeitos sonoros e trilhas do acervo do time. */
export async function sons(/** @type {{ busca?: string, categoria?: string }} */ input) {
  if (!conectado()) return { ok: false, lines: [SEM_CONEXAO] };
  try {
    const r = await api().get('/api/desktop/sons');
    const q = t(input.busca, 60).toLowerCase();
    const itens = (Array.isArray(r?.itens) ? r.itens : [])
      .filter((/** @type {any} */ s) => !input.categoria || s.categoria === input.categoria)
      .filter((/** @type {any} */ s) => !q || `${s.nome} ${s.tipo ?? ''}`.toLowerCase().includes(q));
    if (!itens.length) return { ok: true, lines: ['Nenhum som do time com essa busca. A biblioteca do editor também tem efeitos e músicas grátis: get sfx-search / get music-search.'], data: [] };
    return { ok: true, lines: [`${itens.length} sons do time:`, ...itens.slice(0, 40).map(linhaSom)], data: itens };
  } catch (e) { return erro(e); }
}

/* ── trazer ──────────────────────────────────────────────────────────── */

/** O tipo pelo começo do arquivo, quando o nome não diz. */
function extensaoPeloConteudo(/** @type {string} */ arquivo) {
  const b = Buffer.alloc(16);
  const fd = fs.openSync(arquivo, 'r');
  try { fs.readSync(fd, b, 0, 16, 0); } finally { fs.closeSync(fd); }
  const s = b.toString('latin1');
  if (s.slice(4, 8) === 'ftyp') return /M4A/.test(s.slice(8, 12)) ? '.m4a' : '.mp4';
  if (b[0] === 0x89 && s.slice(1, 4) === 'PNG') return '.png';
  if (b[0] === 0xff && b[1] === 0xd8) return '.jpg';
  if (s.slice(0, 4) === 'RIFF') return s.slice(8, 12) === 'WAVE' ? '.wav' : s.slice(8, 12) === 'WEBP' ? '.webp' : '';
  if (s.slice(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return '.mp3';
  if (s.slice(0, 4) === '\x1aE\xdf\xa3') return '.webm';
  return '';
}

function sondar(/** @type {string} */ arquivo) {
  try {
    const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=width,height', '-of', 'json', arquivo], { encoding: 'utf8', timeout: 20000, windowsHide: true });
    const j = JSON.parse(String(r.stdout || '{}'));
    const v = (j.streams ?? []).find((/** @type {any} */ s) => s.width);
    const d = Number(j.format?.duration);
    return { duracao: Number.isFinite(d) && d > 0 ? Number(d.toFixed(3)) : null, largura: v?.width ?? null, altura: v?.height ?? null };
  } catch { return { duracao: null, largura: null, altura: null }; }
}

const NA_LIBRARY = /** @type {Record<string, string>} */ ({ lipsync: 'fala.mp4', audio: 'audio.mp3', avatar: 'avatar', geracao: 'gerada' });

const limpo = (/** @type {string} */ s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(-80);

/** O nome no projeto: diz o que é (a timeline mostra o nome do arquivo). */
function nomeNoProjeto(/** @type {{ tipo: string, id: number, nome?: string }} */ item, /** @type {string} */ ext) {
  if (item.tipo === 'lipsync') return `fala-${item.id}${ext || '.mp4'}`;
  if (item.tipo === 'audio') return `audio-${item.id}${ext || '.mp3'}`;
  const base = item.nome ? limpo(path.basename(item.nome, path.extname(item.nome))) : '';
  const prefixo = item.tipo === 'avatar' ? 'avatar' : item.tipo === 'geracao' ? 'gerada' : '';
  const tronco = [prefixo, base].filter(Boolean).join('-') || `${item.tipo}`;
  return `${tronco.endsWith(`-${item.id}`) ? tronco : `${tronco}-${item.id}`}${ext}`;
}

/** Uma entrada: {tipo, id} ou "drive:12" / "fala:3". */
function itemDe(/** @type {unknown} */ x) {
  if (typeof x === 'string') {
    const m = /^(fala|lipsync|audio|avatar|drive|geracao|broll|som)[:\s#-]*(\d+)$/i.exec(x.trim());
    if (!m) return null;
    const tipo = { fala: 'lipsync', broll: 'drive', som: 'drive' }[m[1].toLowerCase()] ?? m[1].toLowerCase();
    return { tipo, id: Number(m[2]) };
  }
  if (!x || typeof x !== 'object') return null;
  const o = /** @type {Record<string, unknown>} */ (x);
  const tipo = { fala: 'lipsync', broll: 'drive', som: 'drive' }[String(o.tipo)] ?? String(o.tipo ?? '');
  const id = Number(o.id);
  if (!TIPOS.includes(/** @type {any} */ (tipo)) || !Number.isInteger(id) || id <= 0) return null;
  return { tipo, id, nome: typeof o.nome === 'string' ? o.nome : undefined, hash: typeof o.hash === 'string' ? o.hash : undefined };
}

/**
 * Traz arquivos do painel para assets/ do projeto. O original fica uma vez na Library do PC (mesma marca: não baixa
 * de novo; marca nova: baixa a versão nova). Diz o caminho, a duração e o tamanho de cada um, para o film.html.
 */
export async function trazer(/** @type {{ itens: unknown[] }} */ input, /** @type {Contexto} */ c) {
  if (!conectado()) return { ok: false, lines: [SEM_CONEXAO] };
  const itens = (Array.isArray(input.itens) ? input.itens : [input.itens]).map(itemDe);
  if (!itens.length || itens.some((i) => !i)) return { ok: false, usage: true, lines: ['Cada item é {"tipo":"lipsync|audio|avatar|drive|geracao","id":N} (ou "drive:N", "fala:N").'] };
  let pasta;
  try { pasta = projetoDe(c); } catch (e) { return erro(e); }
  const assets = path.join(pasta, 'assets');
  fs.mkdirSync(assets, { recursive: true });
  const lines = [];
  const data = [];
  let falhas = 0;
  for (const item of /** @type {Array<{ tipo: string, id: number, nome?: string, hash?: string }>} */ (itens)) {
    try {
      c.say?.(`Trazendo ${item.tipo} ${item.id}…`);
      const arquivo = `/api/desktop/arquivo/${item.tipo}/${item.id}`;
      const guardado = await guardar(api(), { tipo: item.tipo, id: item.id, nome: item.nome || NA_LIBRARY[item.tipo] || item.tipo, hash: item.hash ?? null, arquivo }, { atualizar: true });
      const ext = path.extname(guardado.caminho) || extensaoPeloConteudo(guardado.caminho);
      const nome = nomeNoProjeto(item, ext);
      const destino = path.join(assets, nome);
      const igual = fs.existsSync(destino) && fs.statSync(destino).size === fs.statSync(guardado.caminho).size && guardado.acao !== 'atualizado';
      if (!igual) fs.copyFileSync(guardado.caminho, destino);
      const info = sondar(destino);
      const src = `assets/${nome}`;
      const vtt = path.join(assets, `${path.basename(nome, ext)}.vtt`);
      const fala = item.tipo === 'lipsync' || item.tipo === 'audio';
      data.push({ ...item, src, ...info, palavras: fs.existsSync(vtt) ? `assets/${path.basename(vtt)}` : null });
      lines.push(`- ${src}${info.duracao ? ` · ${info.duracao} s` : ''}${info.largura ? ` · ${info.largura}×${info.altura}` : ''}${guardado.acao === 'atualizado' ? ' · versão nova do painel' : ''}`
        + (fala && !fs.existsSync(vtt) ? ` · sem as palavras ainda: get asr --src ${src}` : ''));
    } catch (e) {
      falhas += 1;
      lines.push(`- ${item.tipo} ${item.id}: ${e instanceof ErroPainel && e.status === 401 ? SEM_CONEXAO : e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { ok: falhas < itens.length, lines: [`No projeto (${itens.length - falhas} de ${itens.length}):`, ...lines], data };
}
