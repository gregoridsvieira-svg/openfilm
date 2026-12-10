import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { hyperframes } from './motion.mjs';
import { kitNoProjeto } from './acoes.mjs';

const projeto = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-motion-'));
const ctx = { project: projeto, cwd: projeto, say: () => {} };

test('hyperframes novo põe a composição com o GSAP e a ponte, e não sobrescreve', async () => {
  const r = await hyperframes({ acao: 'novo', nome: 'Gancho Número' }, ctx);
  assert.equal(r.ok, true, r.lines.join('\n'));
  for (const f of ['index.html', 'gsap.min.js', 'hf-ponte.js']) assert.ok(fs.existsSync(path.join(projeto, 'motion', 'gancho-numero', f)), f);
  const html = fs.readFileSync(path.join(projeto, 'motion', 'gancho-numero', 'index.html'), 'utf8');
  assert.match(html, /data-composition-id=/);
  assert.ok(html.lastIndexOf('hf-ponte.js') > html.lastIndexOf('__timelines'), 'a ponte é o último script');
  assert.equal((await hyperframes({ acao: 'novo', nome: 'gancho-numero' }, ctx)).ok, false);
  assert.equal((await hyperframes({ acao: 'novo', nome: 'x', modelo: 'nao-existe' }, ctx)).ok, false);
});

test('o kit não leva o projeto Remotion nem os modelos do HyperFrames', () => {
  kitNoProjeto(projeto);
  assert.ok(fs.existsSync(path.join(projeto, 'mc', 'hf-ponte.js')));
  assert.ok(!fs.existsSync(path.join(projeto, 'mc', 'remotion')));
  assert.ok(!fs.existsSync(path.join(projeto, 'mc', 'hyperframes')));
});
