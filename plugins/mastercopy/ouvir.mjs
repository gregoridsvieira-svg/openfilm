// @ts-check
/**
 * Ouvir um vídeo ou áudio: o que o som faz na edição. Tudo no computador, com o ffmpeg.
 *
 * - Os sons pontuais (efeitos): ataques de energia que não são o começo de uma palavra, cada um com o tipo provável
 *   pelo timbre (impacto grave, clique/pop agudo, whoosh, riser, ding) e o encaixe com o corte e a palavra mais perto.
 * - A trilha: se há música por baixo da voz, o nível dela em relação à fala, a curva (onde sobe, baixa, para) e o
 *   andamento.
 * - A loudness integrada e as imagens da onda e do espectro, com os cortes e os efeitos marcados.
 *
 * É leitura por energia e timbre, sem separar a voz: em anúncio com fala limpa acerta bem; com música alta por baixo,
 * efeito discreto pode passar. O agente confere ouvindo os trechos e olhando as imagens.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SR = 16000;
const PASSO = 160; // 10 ms
const r3 = (/** @type {number} */ n) => Math.round(n * 1000) / 1000;
const db = (/** @type {number} */ e) => 10 * Math.log10(e + 1e-12);

/** O som em mono, 16 kHz, como números (até 10 minutos). */
export function lerPcm(/** @type {string} */ arquivo) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', arquivo, '-vn', '-ac', '1', '-ar', String(SR), '-t', '600', '-f', 'f32le', '-'],
    { maxBuffer: 600 * SR * 4 + 1024, timeout: 300000, windowsHide: true });
  if (r.error) throw new Error(`ffmpeg não rodou (${r.error.message}).`);
  const b = /** @type {Buffer} */ (r.stdout);
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4));
}

/** Um biquad (RBJ) aplicado ao sinal inteiro. */
function biquad(/** @type {Float32Array} */ x, /** @type {'lp' | 'hp' | 'bp'} */ tipo, /** @type {number} */ f0, q = 0.707) {
  const w = (2 * Math.PI * f0) / SR;
  const a = Math.sin(w) / (2 * q);
  const c = Math.cos(w);
  let b0; let b1; let b2;
  if (tipo === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else if (tipo === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  else { b0 = a; b1 = 0; b2 = -a; }
  const a0 = 1 + a; const a1 = -2 * c; const a2 = 1 - a;
  const y = new Float32Array(x.length);
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
  for (let i = 0; i < x.length; i += 1) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/** Energia (dB) a cada 10 ms. */
function energia(/** @type {Float32Array} */ x) {
  const n = Math.floor(x.length / PASSO);
  const out = new Float32Array(n);
  for (let k = 0; k < n; k += 1) {
    let s = 0;
    for (let i = k * PASSO; i < (k + 1) * PASSO; i += 1) s += x[i] * x[i];
    out[k] = db(s / PASSO);
  }
  return out;
}

const mediana = (/** @type {number[]} */ v) => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/** As bandas de um sinal: grave (<180 Hz), voz (300–3400 Hz), agudo (>5 kHz) e total, em dB a cada 10 ms. */
export function bandas(/** @type {Float32Array} */ x) {
  return {
    total: energia(x),
    grave: energia(biquad(x, 'lp', 180)),
    voz: energia(biquad(biquad(x, 'hp', 300), 'lp', 3400)),
    agudo: energia(biquad(x, 'hp', 5000)),
  };
}

/**
 * Os ataques: onde a energia sobe de repente em alguma banda (o começo de um som). Força em dB acima do que vinha
 * antes; um ataque a cada 120 ms no máximo.
 */
export function ataques(/** @type {ReturnType<typeof bandas>} */ b, limiar = 9) {
  const n = b.total.length;
  const forca = new Float32Array(n);
  for (let k = 4; k < n; k += 1) {
    let f = 0;
    for (const banda of [b.grave, b.voz, b.agudo]) {
      const antes = (banda[k - 2] + banda[k - 3] + banda[k - 4]) / 3;
      f = Math.max(f, banda[k] - antes, banda[Math.min(n - 1, k + 1)] - antes);
    }
    forca[k] = b.total[k] < -55 ? 0 : f;
  }
  const out = [];
  for (let k = 1; k < n - 1; k += 1) {
    if (forca[k] < limiar || forca[k] < forca[k - 1] || forca[k] < forca[k + 1]) continue;
    const t = k / 100;
    if (out.length && t - out[out.length - 1].t < 0.12) { if (forca[k] > out[out.length - 1].forca) out[out.length - 1] = { t, k, forca: forca[k] }; continue; }
    out.push({ t, k, forca: forca[k] });
  }
  return out;
}

/** Quanto tempo o som que começou em k fica acima do que vinha antes (+6 dB). */
function duracaoDoSom(/** @type {Float32Array} */ e, /** @type {number} */ k) {
  const base = Math.min(e[Math.max(0, k - 3)], e[Math.max(0, k - 5)]);
  let j = k;
  while (j < e.length - 1 && j - k < 300 && e[j] > base + 6) j += 1;
  return (j - k) / 100;
}

/** O tipo provável de um som pontual pelo timbre e pela forma. */
export function tipoDoSom(/** @type {ReturnType<typeof bandas>} */ b, /** @type {number} */ k) {
  const fim = Math.min(b.total.length - 1, k + 30);
  const pico = (/** @type {Float32Array} */ e) => { let m = -200; for (let j = k; j <= fim; j += 1) m = Math.max(m, e[j]); return m; };
  const g = pico(b.grave); const v = pico(b.voz); const a = pico(b.agudo);
  const dur = duracaoDoSom(b.total, k);
  if (g - Math.max(v, a) > 6 && dur <= 1.2) return { tipo: 'impacto', dur };
  if (a - v > 3 && dur <= 0.15) return { tipo: 'clique', dur };
  if (a >= v - 4 && dur > 0.15 && dur <= 0.9) return { tipo: 'whoosh', dur };
  if (dur > 0.45 && v - g > 6) return { tipo: 'ding', dur };
  if (dur <= 0.2) return { tipo: 'pop', dur };
  return { tipo: 'outro', dur };
}

/**
 * Os risers: a energia sobe devagar (0,4 a 2,5 s) e bastante (12 dB ou mais) até um pico. O som é marcado no pico,
 * que é onde ele "chega" (o corte ou a revelação); `de` é onde começou a subir.
 */
export function risers(/** @type {ReturnType<typeof bandas>} */ b) {
  const e = b.total;
  const n = e.length;
  const suave = new Float32Array(n);
  for (let k = 0; k < n; k += 1) { let s = 0; let c = 0; for (let j = Math.max(0, k - 4); j <= Math.min(n - 1, k + 4); j += 1) { s += e[j]; c += 1; } suave[k] = s / c; }
  const out = [];
  for (let k = 50; k < n; k += 1) {
    if (suave[k] < suave[k - 1] || (k + 1 < n && suave[k + 1] > suave[k])) continue;   // só picos
    // volta enquanto vinha subindo (tolera 1 dB de tremida)
    let j = k;
    let menor = suave[k];
    while (j > 0 && k - j < 250 && suave[j - 1] <= menor + 1) { j -= 1; menor = Math.min(menor, suave[j]); }
    const subida = (k - j) / 100;
    const ganho = suave[k] - menor;
    const meio = suave[Math.round((j + k) / 2)];
    // de verdade gradual: no meio do caminho já subiu um pouco e ainda falta subir
    // timbre de voz no pico (uma sílaba que cresce) não é riser
    const voz = b.voz[k] - Math.max(b.agudo[k], b.grave[k]) > 8;
    if (!voz && subida >= 0.4 && ganho >= 12 && meio - menor >= 2 && suave[k] - meio >= 4) {
      if (out.length && k / 100 - out[out.length - 1].t < 0.5) continue;
      out.push({ t: r3(k / 100), de: r3(j / 100), ganho: Math.round(ganho) });
    }
  }
  return out;
}

/** As palavras com o tempo de cada uma, das marcas <00:00:01.400> do .vtt (sem marcas: o começo de cada linha). */
export function palavrasDoVtt(/** @type {string} */ texto) {
  const seg = (/** @type {string} */ s) => { const p = s.split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
  const out = [];
  for (const bloco of String(texto).replace(/\r/g, '').split(/\n{2,}/)) {
    const m = /((?:\d+:)?\d+:\d+(?:\.\d+)?)\s*-->\s*((?:\d+:)?\d+:\d+(?:\.\d+)?)/.exec(bloco);
    if (!m) continue;
    const linhas = bloco.split('\n');
    const corpo = linhas.slice(linhas.findIndex((l) => l.includes('-->')) + 1).join(' ');
    let t = seg(m[1]);
    for (const parte of corpo.split(/(<(?:\d+:)?\d+:\d+(?:\.\d+)?>)/)) {
      const marca = /^<(.+)>$/.exec(parte);
      if (marca) { t = seg(marca[1]); continue; }
      for (const w of parte.replace(/<[^>]+>/g, '').split(/\s+/).filter(Boolean)) out.push({ t: r3(t), palavra: w });
    }
  }
  return out;
}

/** A loudness integrada (LUFS) pelo ebur128 do ffmpeg. */
function loudness(/** @type {string} */ arquivo) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', arquivo, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', timeout: 300000, windowsHide: true, maxBuffer: 64 << 20 });
  const m = /I:\s+(-?[\d.]+) LUFS/.exec(String(r.stderr ?? '').split('Summary:').pop() ?? '');
  return m ? Number(m[1]) : null;
}

/** O andamento (BPM) pela autocorrelação da energia grave, quando é claro. */
function andamento(/** @type {Float32Array} */ grave) {
  const n = grave.length;
  if (n < 600) return null;
  const env = new Float32Array(n);
  for (let k = 1; k < n; k += 1) env[k] = Math.max(0, grave[k] - grave[k - 1]);
  let melhor = { bpm: 0, v: 0, lag: 0 };
  let soma = 0;
  const vals = [];
  for (let lag = 33; lag <= 100; lag += 1) { // 180–60 BPM
    let v = 0;
    for (let k = lag; k < n; k += 1) v += env[k] * env[k - lag];
    vals.push(v); soma += v;
    if (v > melhor.v) melhor = { bpm: 6000 / lag, v, lag };
  }
  const media = soma / vals.length;
  /* pico na borda da faixa (60 ou 180) é sinal sem batida, não andamento */
  return melhor.lag > 34 && melhor.lag < 99 && melhor.v > media * 2.2 ? Math.round(melhor.bpm) : null;
}

/**
 * Ouvir um arquivo. `palavras` e `cortes` (do analisar) ligam cada som à palavra e ao corte mais perto.
 * @param {string} arquivo @param {{ palavras?: Array<{ t: number, palavra: string }>, cortes?: number[] }} [o]
 */
export function ouvirArquivo(arquivo, o = {}) {
  const x = lerPcm(arquivo);
  const dur = x.length / SR;
  if (dur < 0.3) return { duracao: r3(dur), sons: [], trilha: { presente: false }, loudness: null, metricas: {} };
  const b = bandas(x);
  const palavras = o.palavras ?? [];
  const cortes = o.cortes ?? [];
  const n = b.total.length;
  // onde há fala: 0,35 s depois do começo de cada palavra (sem .vtt, onde a banda da voz manda)
  const fala = new Uint8Array(n);
  if (palavras.length) for (const p of palavras) for (let k = Math.round(p.t * 100); k < Math.min(n, Math.round(p.t * 100) + 35); k += 1) fala[k] = 1;
  else for (let k = 0; k < n; k += 1) fala[k] = b.voz[k] > -40 && b.voz[k] - b.grave[k] > 3 && b.voz[k] - b.agudo[k] > 6 ? 1 : 0;
  const perto = (/** @type {number} */ t, /** @type {number[]} */ lista) => { let m = null; for (const c of lista) if (m == null || Math.abs(c - t) < Math.abs(m - t)) m = c; return m; };

  const sons = [];
  const subidas = risers(b);
  const dentroDeRiser = (/** @type {number} */ t) => subidas.some((r) => t >= r.de - 0.05 && t <= r.t + 0.15);
  let fimDoUltimo = -1;
  for (const at of ataques(b)) {
    if (dentroDeRiser(at.t)) continue;
    // a cauda do som anterior não é som novo (a não ser bem mais forte)
    if (at.t < fimDoUltimo && !(sons.length && at.forca > sons[sons.length - 1].forca + 6)) continue;
    // um ataque fraco logo depois de outro é rebote da cauda (o codec, o eco), não som novo
    if (at.forca < 14 && at.t < fimDoUltimo + 0.3) continue;
    const comecoDePalavra = palavras.some((p) => Math.abs(p.t - at.t) < 0.07);
    const { tipo, dur: d } = tipoDoSom(b, at.k);
    // começo de palavra com timbre de voz é sílaba, não efeito
    if (comecoDePalavra && (tipo === 'outro' || tipo === 'pop' || tipo === 'ding' || tipo === 'clique')) continue;
    if (!palavras.length && fala[at.k] && (tipo === 'outro' || tipo === 'pop')) continue;
    const c = perto(at.t, cortes);
    const w = palavras.length ? palavras.reduce((m, p) => (Math.abs(p.t - at.t) < Math.abs(m.t - at.t) ? p : m)) : null;
    fimDoUltimo = at.t + Math.max(0.25, Math.min(1, d));
    sons.push({ t: r3(at.t), tipo, duracao: d, forca: Math.round(at.forca),
      corte: c != null && Math.abs(c - at.t) < 1 ? { n: cortes.indexOf(c) + 1, t: c, delta: r3(at.t - c) } : null,
      palavra: w && Math.abs(w.t - at.t) < 0.6 ? { texto: w.palavra, t: w.t, delta: r3(at.t - w.t) } : null });
  }

  for (const r of subidas) {
    const c = perto(r.t, cortes);
    const w = palavras.length ? palavras.reduce((m, p) => (Math.abs(p.t - r.t) < Math.abs(m.t - r.t) ? p : m)) : null;
    sons.push({ t: r.t, tipo: 'riser', duracao: r3(r.t - r.de), forca: r.ganho, de: r.de,
      corte: c != null && Math.abs(c - r.t) < 1 ? { n: cortes.indexOf(c) + 1, t: c, delta: r3(r.t - c) } : null,
      palavra: w && Math.abs(w.t - r.t) < 0.6 ? { texto: w.palavra, t: w.t, delta: r3(r.t - w.t) } : null });
  }
  sons.sort((a, b2) => a.t - b2.t);

  // a trilha: a energia onde não há fala nem efeito, a cada 0,5 s
  const efeito = new Uint8Array(n);
  for (const s of sons) {
    const de = s.tipo === 'riser' ? (s.de ?? s.t) : s.t;
    const ate = s.tipo === 'riser' ? s.t + 0.2 : s.t + Math.max(0.15, s.duracao);
    for (let k = Math.round(de * 100) - 2; k < Math.min(n, Math.round(ate * 100)); k += 1) if (k >= 0) efeito[k] = 1;
  }
  const nivelFala = mediana([...b.total].filter((_, k) => fala[k]));
  const curva = [];
  for (let k0 = 0; k0 < n; k0 += 50) {
    const v = [];
    for (let k = k0; k < Math.min(n, k0 + 50); k += 1) if (!fala[k] && !efeito[k]) v.push(b.total[k]);
    curva.push(v.length >= 10 ? mediana(v) : null);
  }
  const fundo = curva.filter((v) => v != null);
  const nivelFundo = mediana(/** @type {number[]} */ (fundo));
  const presente = fundo.length >= 4 && nivelFundo > -50 && (!palavras.length || nivelFala - nivelFundo < 30);
  const trechos = [];
  if (presente) {
    curva.forEach((v, i) => {
      const nivel = v == null ? null : Math.round(v - nivelFala);
      const ult = trechos[trechos.length - 1];
      if (ult && (nivel == null || (ult.nivel != null && Math.abs(nivel - ult.nivel) <= 4))) { ult.ate = r3(Math.min(dur, (i + 1) * 0.5)); return; }
      trechos.push({ de: r3(i * 0.5), ate: r3(Math.min(dur, (i + 1) * 0.5)), nivel });
    });
  }
  const mudancas = [];
  for (let i = 1; i < trechos.length; i += 1) {
    const a = trechos[i - 1].nivel; const z = trechos[i].nivel;
    if (a == null || z == null) continue;
    if (z - a >= 6) mudancas.push({ t: trechos[i].de, o_que: 'sobe', db: z - a });
    else if (a - z >= 6) mudancas.push({ t: trechos[i].de, o_que: z < -38 ? 'para' : 'baixa', db: z - a });
  }
  const porTipo = sons.reduce((m, s) => ({ ...m, [s.tipo]: (m[s.tipo] ?? 0) + 1 }), /** @type {Record<string, number>} */ ({}));
  const comCorte = sons.filter((s) => s.corte);
  return {
    duracao: r3(dur),
    loudness: loudness(arquivo),
    sons,
    trilha: presente ? { presente: true, nivel_rel_fala_db: Math.round(nivelFundo - nivelFala), bpm: andamento(b.grave), curva: trechos, mudancas } : { presente: false },
    metricas: {
      sons_por_10s: r3((sons.length / dur) * 10), por_tipo: porTipo,
      cortes_com_som: cortes.length ? r3(new Set(comCorte.map((s) => s.corte?.n)).size / cortes.length) : null,
      adiantamento_no_corte: comCorte.length ? r3(mediana(comCorte.map((s) => s.corte?.delta ?? 0))) : null,
    },
  };
}

/** A onda e o espectro numa imagem, com os cortes (vermelho) e os efeitos (amarelo) marcados. */
export function imagemDoSom(/** @type {string} */ arquivo, /** @type {string} */ saida, /** @type {number} */ dur, /** @type {number[]} */ cortes, /** @type {number[]} */ sons) {
  const W = 1600;
  const marca = (/** @type {number} */ t, /** @type {string} */ cor, /** @type {number} */ h) => `drawbox=x=${Math.round((t / dur) * W)}:y=0:w=2:h=${h}:color=${cor}@0.9:t=fill`;
  const filtro = [
    `[0:a]aformat=channel_layouts=mono,showwavespic=s=${W}x200:colors=0x9fd3ff[o]`,
    `[0:a]aformat=channel_layouts=mono,showspectrumpic=s=${W}x300:legend=0:scale=log:fscale=log[e]`,
    `[o][e]vstack[s]`,
    `[s]${[...cortes.map((t) => marca(t, 'red', 500)), ...sons.map((t) => marca(t, 'yellow', 200))].join(',') || 'null'}[f]`,
  ].join(';');
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-i', arquivo, '-filter_complex', filtro, '-map', '[f]', '-frames:v', '1', saida], { timeout: 120000, windowsHide: true });
  return r.status === 0 && fs.existsSync(saida) ? saida : null;
}

/** As linhas do que o som faz, para o agente. */
export function linhasDoSom(/** @type {ReturnType<typeof ouvirArquivo>} */ s) {
  const L = [];
  const m = s.metricas;
  L.push(`Som: ${s.loudness != null ? `${s.loudness} LUFS · ` : ''}${s.sons.length} efeitos (${m.sons_por_10s} a cada 10 s${Object.keys(m.por_tipo ?? {}).length ? `: ${Object.entries(m.por_tipo).map(([k, v]) => `${v} ${k}`).join(', ')}` : ''})`
    + `${m.cortes_com_som != null ? ` · ${Math.round(m.cortes_com_som * 100)}% dos cortes com som` : ''}${m.adiantamento_no_corte != null ? ` · no corte, o som vem ${m.adiantamento_no_corte < 0 ? `${Math.abs(m.adiantamento_no_corte)} s antes` : `${m.adiantamento_no_corte} s depois`}` : ''}`);
  const t = s.trilha;
  L.push(t.presente ? `Trilha: sim, ${t.nivel_rel_fala_db} dB abaixo da fala${t.bpm ? ` · ~${t.bpm} BPM` : ''}${t.mudancas?.length ? ` · ${t.mudancas.map((x) => `${x.o_que} em ${x.t.toFixed(1)} s`).join(', ')}` : ''}` : 'Trilha: não dá para ouvir música por baixo da fala.');
  for (const x of s.sons.slice(0, 40)) {
    L.push(`- ${x.t.toFixed(2)} s ${x.tipo} (${x.duracao} s, +${x.forca} dB)${x.corte ? ` · corte ${x.corte.n} ${x.corte.delta <= 0 ? `${Math.abs(x.corte.delta)} s antes` : `${x.corte.delta} s depois`}` : ''}${x.palavra ? ` · em "${x.palavra.texto}" (${x.palavra.delta >= 0 ? '+' : ''}${x.palavra.delta} s)` : ''}`);
  }
  return L;
}

/**
 * A ação: ouvir um vídeo ou áudio do projeto (ou o caminho que veio no chat). Liga aos cortes e às palavras da
 * análise, se já houver, e grava em .mastercopy/analises/<nome>/som.json e som.png.
 * @param {{ arquivo: string }} input @param {{ project: string | null, cwd: string, say?: (l: string) => void }} c
 */
export async function ouvir(input, c) {
  try {
    const pasta = c.project || c.cwd;
    const arq = path.isAbsolute(String(input.arquivo ?? '')) ? String(input.arquivo) : path.resolve(pasta, String(input.arquivo ?? ''));
    if (!input.arquivo || !fs.existsSync(arq)) return { ok: false, usage: true, lines: [`Não achei o arquivo: ${input.arquivo ?? '(nenhum)'}`] };
    const nome = path.basename(arq, path.extname(arq));
    const dir = path.join(pasta, '.mastercopy', 'analises', nome);
    fs.mkdirSync(dir, { recursive: true });
    const partituraArq = path.join(dir, 'partitura.json');
    const partitura = fs.existsSync(partituraArq) ? JSON.parse(fs.readFileSync(partituraArq, 'utf8')) : null;
    const cortes = (partitura?.tomadas ?? []).slice(1).map((/** @type {{ de: number }} */ t) => t.de);
    const vtt = arq.replace(/\.[^.]+$/, '.vtt');
    const palavras = fs.existsSync(vtt) ? palavrasDoVtt(fs.readFileSync(vtt, 'utf8')) : [];
    c.say?.('Ouvindo o som…');
    const som = ouvirArquivo(arq, { palavras, cortes });
    fs.writeFileSync(path.join(dir, 'som.json'), JSON.stringify(som, null, 1));
    const img = imagemDoSom(arq, path.join(dir, 'som.png'), som.duracao, cortes, som.sons.map((s) => s.t));
    if (partitura) {
      partitura.som = { loudness: som.loudness, metricas: som.metricas, trilha: som.trilha };
      for (const tm of partitura.tomadas ?? []) {
        const daqui = som.sons.filter((s) => s.t >= tm.de - 0.25 && s.t < tm.ate - 0.25);
        if (daqui.length && !tm.som) tm.som = daqui.map((s) => s.tipo).join(' + ');
        tm.sons_medidos = daqui.map((s) => ({ t: s.t, tipo: s.tipo, palavra: s.palavra?.texto ?? null }));
      }
      fs.writeFileSync(partituraArq, JSON.stringify(partitura, null, 1));
    }
    const rel = (/** @type {string} */ p) => path.relative(pasta, p).split(path.sep).join('/');
    const lines = [...linhasDoSom(som),
      img ? `Imagem da onda e do espectro (cortes em vermelho, efeitos em amarelo): ${rel(img)}` : '',
      !palavras.length ? 'Sem as palavras: com get asr antes, cada efeito sai ligado à palavra e a fala some da lista de efeitos.' : '',
      partitura ? `Os sons foram para a partitura: ${rel(partituraArq)}` : `Detalhe: ${rel(path.join(dir, 'som.json'))}`,
      'É leitura por energia e timbre: confira os efeitos que vão guiar a edição ouvindo o trecho.'].filter(Boolean);
    return { ok: true, lines, data: som };
  } catch (e) { return { ok: false, lines: [e instanceof Error ? e.message : String(e)] }; }
}
