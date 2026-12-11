import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ouvirArquivo, palavrasDoVtt } from './ouvir.mjs';

test('as palavras do .vtt com o tempo de cada uma', () => {
  const p = palavrasDoVtt('WEBVTT\n\n00:00:00.500 --> 00:00:01.800\n<00:00:00.500>um <00:00:01.000>dois\n\n00:08.000 --> 00:09.000\nclica aqui');
  assert.deepEqual(p, [{ t: 0.5, palavra: 'um' }, { t: 1, palavra: 'dois' }, { t: 8, palavra: 'clica' }, { t: 8, palavra: 'aqui' }]);
});

const temFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('acha impacto, clique, whoosh e riser por cima da trilha, e a fala não vira efeito', { skip: !temFfmpeg && 'sem ffmpeg' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-ouvir-'));
  const wav = path.join(dir, 'teste.wav');
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'sine=f=220:d=9,volume=0.03', '-f', 'lavfi', '-i', 'sine=f=330:d=9,volume=0.03',
    '-f', 'lavfi', '-i', "anoisesrc=d=9:c=pink:a=0.5,highpass=f=300,lowpass=f=3000,volume='if(lt(mod(t,0.5),0.22)*between(t,0.5,1.8)+lt(mod(t,0.5),0.22)*between(t,8.0,8.9),0.6,0)':eval=frame",
    '-f', 'lavfi', '-i', "sine=f=60:d=0.6,volume='0.9*exp(-6*t)':eval=frame,adelay=2000|2000",
    '-f', 'lavfi', '-i', 'anoisesrc=d=0.012:c=white:a=0.9,highpass=f=6000,adelay=3500|3500',
    '-f', 'lavfi', '-i', "anoisesrc=d=0.45:c=white:a=0.6,highpass=f=2500,volume='sin(PI*t/0.45)':eval=frame,adelay=5000|5000",
    '-f', 'lavfi', '-i', "anoisesrc=d=1.2:c=white:a=0.5,highpass=f=1500,volume='pow(t/1.2,3)':eval=frame,adelay=5800|5800",
    '-filter_complex', '[0][1][2][3][4][5][6]amix=inputs=7:normalize=0,atrim=0:9[a]', '-map', '[a]', '-ar', '44100', wav]);
  assert.equal(r.status, 0, String(r.stderr));
  const palavras = palavrasDoVtt('WEBVTT\n\n00:00:00.500 --> 00:00:01.800\n<00:00:00.500>um <00:00:01.000>dois <00:00:01.500>tres\n\n00:00:08.000 --> 00:00:08.900\n<00:00:08.000>clica <00:00:08.500>aqui');
  const s = ouvirArquivo(wav, { palavras, cortes: [2.05, 5.1, 7.0] });
  const tipos = s.sons.map((x) => `${x.tipo}@${x.t.toFixed(1)}`);
  assert.deepEqual(tipos, ['impacto@2.0', 'clique@3.5', 'whoosh@5.0', 'riser@7.0'], tipos.join(' '));
  assert.equal(s.sons[2].corte.n, 2);
  assert.ok(s.sons[2].corte.delta < 0, 'o whoosh vem antes do corte');
  assert.equal(s.trilha.presente, true);
  assert.ok(s.trilha.nivel_rel_fala_db < -10);
  assert.equal(s.metricas.cortes_com_som, 1);
});
