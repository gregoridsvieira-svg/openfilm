import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-acoes-'));
process.env.APPDATA = path.join(tmp, 'appdata');
process.env.OPENFILM_LIBRARY = path.join(tmp, 'library', 'Projects');
process.env.OPENFILM_HOME = path.join(tmp, 'home');
fs.mkdirSync(path.join(process.env.APPDATA, 'mastercopy-openfilm'), { recursive: true });
fs.writeFileSync(path.join(process.env.APPDATA, 'mastercopy-openfilm', 'conexao.json'), JSON.stringify({ painel: 'https://painel.teste', token: 'x'.repeat(40) }));

const FALA = { id: 12, texto: 'Você sabia que 8 segundos bastam? Olha isso.', duracao: 21.4, arquivo: '/api/desktop/arquivo/lipsync/12', nome: 'lipsync-12.mp4', hash: 'h1',
  criativo: { id: 5, codigo: 'AD1044', oferta: 'Oferta X', avatar: 'Ana', decupagem: { ritmo: 'rápido', antes: 30, depois: 21.4 } } };
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(64, 1)]);
const pedidos = [];
let edicaoExiste = false;
let versaoArquivo = 'h1';

globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  pedidos.push(u.pathname + u.search);
  const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
  if (u.pathname === '/api/desktop/edicao') {
    if (!edicaoExiste) return json({ message: 'The route api/desktop/edicao could not be found.' }, 404);
    return json({ fala: { ...FALA, criativo: undefined }, criativo: FALA.criativo, copy: FALA.texto, formato: '9x16', nicho: { id: 1, nome: 'Saúde' },
      briefing: { ritmo: 'rápido', momentos: [{ etapa: 'gancho', fala: 'Você sabia', tela: 'rosto', texto_tela: '8 SEGUNDOS' }] },
      referencias: { itens: [] }, medido: null, midias: [], sons: [], instrucoes: { versao: 'v7', manual: 'REGRA NOVA DO PAINEL' } });
  }
  if (u.pathname === '/api/desktop/lipsyncs') return json({ pagina: 1, paginas: 1, itens: [FALA] });
  if (u.pathname === '/api/desktop/referencias') return json({ nicho: { id: 1, nome: 'Saúde' }, itens: [{ nome: 'Ref vencedora', estado: 'pronta', vencedora: true, tomadas: [{ de: 0, ate: 2.5, tipo: 'broll', modo: 'dividida', mostra: 'relógio', gatilho: '8 segundos' }] }], medido: { frequencia: [] } });
  if (u.pathname === '/api/desktop/recomendadas') return json({ midias: [{ id: 33, tipo: 'video', nome: 'relogio.mp4', nome_arquivo: 'broll-relogio-33.mp4', resumo: 'relógio girando', papeis: ['prova'], duracao: 4 }], sons: [{ ref: 'drive:90', nome: 'whoosh', categoria: 'sfx', ext: '.mp3' }] });
  if (u.pathname.startsWith('/api/desktop/arquivo/')) return new Response(versaoArquivo === 'h1' ? MP4 : Buffer.concat([MP4, Buffer.alloc(10, 2)]), { status: 200 });
  return json({ message: 'não' }, 404);
};

const { contexto, falas, trazer } = await import('./acoes.mjs');
const projeto = path.join(tmp, 'projeto');
fs.mkdirSync(projeto);
const ctx = { project: projeto, cwd: projeto, say: () => {} };

test('falas lista o número de cada fala', async () => {
  const r = await falas({});
  assert.equal(r.ok, true);
  assert.match(r.lines.join('\n'), /fala 12 \(AD1044 · Oferta X · Ana · 21.4 s\)/);
});

test('contexto sem a rota nova monta com as antigas, grava .mastercopy e põe as páginas do time', async () => {
  const r = await contexto({ fala: 12 }, ctx);
  assert.equal(r.ok, true, r.lines.join('\n'));
  const texto = r.lines.join('\n');
  assert.match(texto, /Áudio já decupado/);
  assert.match(texto, /Ref vencedora/);
  assert.match(texto, /0\.0–2\.5 s broll · dividida · mostra relógio/);
  assert.match(texto, /drive 33 · vídeo 4 s/);
  assert.match(texto, /versão de fábrica/);
  assert.ok(fs.existsSync(path.join(projeto, '.mastercopy', 'fala-12.md')));
  assert.ok(fs.existsSync(path.join(projeto, 'mc-texto.html')));
  assert.ok(fs.existsSync(path.join(projeto, 'mc-flash.html')));
});

test('contexto com a rota nova traz o briefing e guarda as instruções do painel', async () => {
  edicaoExiste = true;
  const r = await contexto({ criativo: 5 }, ctx);
  assert.equal(r.ok, true, r.lines.join('\n'));
  const texto = r.lines.join('\n');
  assert.match(texto, /Briefing de edição/);
  assert.match(texto, /texto na tela: "8 SEGUNDOS"/);
  assert.match(texto, /REGRA NOVA DO PAINEL/);
  assert.match(texto, /versão v7/);
  edicaoExiste = false;
  const offline = await contexto({ fala: 12 }, ctx);
  assert.match(offline.lines.join('\n'), /REGRA NOVA DO PAINEL/, 'a versão guardada vale depois');
});

test('trazer põe a fala em assets com nome que diz o que é e baixa de novo quando a marca muda', async () => {
  const r = await trazer({ itens: ['fala:12', { tipo: 'drive', id: 33, nome: 'broll-relogio-33.mp4', hash: 'a' }] }, ctx);
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.ok(fs.existsSync(path.join(projeto, 'assets', 'fala-12.mp4')));
  assert.ok(fs.existsSync(path.join(projeto, 'assets', 'broll-relogio-33.mp4')));
  assert.match(r.lines.join('\n'), /get asr --src assets\/fala-12\.mp4/);
  const antes = fs.statSync(path.join(projeto, 'assets', 'broll-relogio-33.mp4')).size;
  versaoArquivo = 'h2';
  const de2 = await trazer({ itens: [{ tipo: 'drive', id: 33, nome: 'broll-relogio-33.mp4', hash: 'b' }] }, ctx);
  assert.match(de2.lines.join('\n'), /versão nova do painel/);
  assert.notEqual(fs.statSync(path.join(projeto, 'assets', 'broll-relogio-33.mp4')).size, antes);
});

test('item inválido é recusado sem baixar', async () => {
  const r = await trazer({ itens: ['qualquer:1'] }, ctx);
  assert.equal(r.ok, false);
  assert.equal(r.usage, true);
});

test('kit põe as páginas do time e os modelos de motion com o GSAP', async () => {
  const { kit } = await import('./acoes.mjs');
  const r = await kit({}, ctx);
  assert.equal(r.ok, true, r.lines.join('\n'));
  for (const f of ['mc/gsap.min.js', 'mc/modelos/numero.html', 'mc/modelos/lista.html', 'mc/modelos/_base.css']) assert.ok(fs.existsSync(path.join(projeto, f)), f);
  assert.match(fs.readFileSync(path.join(projeto, 'mc/modelos/titulo.html'), 'utf8'), /src="\.\.\/mc\/gsap\.min\.js"/);
});
