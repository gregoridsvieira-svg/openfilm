import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { analisar, instantesDosQuadros, linhasDoVtt, tomadasDosCortes } from './analise.mjs';

test('cortes viram tomadas, e o flash de um quadro junta com a seguinte', () => {
  assert.deepEqual(tomadasDosCortes([2, 5], 6.5), [{ de: 0, ate: 2 }, { de: 2, ate: 5 }, { de: 5, ate: 6.5 }]);
  assert.deepEqual(tomadasDosCortes([2, 2.1, 5], 6.5), [{ de: 0, ate: 2.1 }, { de: 2.1, ate: 5 }, { de: 5, ate: 6.5 }]);
});

test('um quadro no meio de cada tomada, mais nas longas, com teto', () => {
  assert.deepEqual(instantesDosQuadros([{ de: 0, ate: 2 }, { de: 2, ate: 10 }]).map((q) => q.t), [1, 3, 5, 7, 9]);
  assert.equal(instantesDosQuadros(Array.from({ length: 80 }, (_, i) => ({ de: i, ate: i + 1 }))).length, 48);
});

test('as linhas do .vtt com o tempo', () => {
  const l = linhasDoVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\n<00:00:01.000>Você <00:00:01.400>sabia\n\n00:03.000 --> 00:04.000\nque');
  assert.deepEqual(l, [{ de: 1, ate: 2.5, fala: 'Você sabia' }, { de: 3, ate: 4, fala: 'que' }]);
});

const temFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('analisar copia a referência, acha os cortes e faz a folha de quadros', { skip: !temFfmpeg && 'sem ffmpeg' }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-analise-'));
  const video = path.join(tmp, 'Anúncio Teste.mp4');
  spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=360x640:d=2', '-f', 'lavfi', '-i', 'testsrc2=s=360x640:d=3', '-f', 'lavfi', '-i', 'color=c=blue:s=360x640:d=1.5',
    '-filter_complex', '[0][1][2]concat=n=3:v=1:a=0[v]', '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30', video]);
  const projeto = path.join(tmp, 'projeto');
  fs.mkdirSync(projeto);
  const r = await analisar({ arquivo: video }, { project: projeto, cwd: projeto });
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.equal(r.data.src, 'referencias/anuncio-teste.mp4');
  assert.equal(r.data.metricas.tomadas, 3);
  assert.equal(r.data.folhas.length, 1);
  assert.ok(fs.existsSync(path.join(projeto, r.data.folhas[0])));
  const p = JSON.parse(fs.readFileSync(path.join(projeto, r.data.partitura), 'utf8'));
  assert.equal(p.tomadas.length, 3);
  assert.equal(p.tomadas[1].de, 2);
  const m = await analisar({ arquivo: video, papel: 'material', nome: 'broll prova' }, { project: projeto, cwd: projeto });
  assert.equal(m.data.src, 'assets/broll-prova.mp4');
});
