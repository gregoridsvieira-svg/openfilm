// @ts-check
/**
 * Dissecar um vídeo que a pessoa mandou no chat: o que se mede sem olhar (duração, cortes de cena, ritmo, silêncios,
 * palavras com tempo quando já existem) e as folhas de quadros para o agente olhar. O que cada tomada mostra, o modo
 * de tela, o texto e o efeito são do agente, que olha as folhas e preenche a partitura (skill mastercopy-dissecar).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { imagemDoSom, linhasDoSom, ouvirArquivo, palavrasDoVtt } from './ouvir.mjs';

/** @typedef {{ project: string | null, cwd: string, say?: (line: string) => void }} Contexto */

const VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;
const IMAGEM = /\.(png|jpe?g|webp|gif)$/i;
const AUDIO = /\.(mp3|wav|m4a|aac|ogg|flac)$/i;

const limpo = (/** @type {string} */ s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'video';
const r3 = (/** @type {number} */ n) => Math.round(n * 1000) / 1000;
const mmss = (/** @type {number} */ s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

function rodar(/** @type {string} */ bin, /** @type {string[]} */ args, timeout = 180000) {
  const r = spawnSync(bin, args, { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 64 << 20 });
  if (r.error) throw new Error(`${bin} não rodou (${r.error.message}). O editor precisa do ffmpeg instalado.`);
  return r;
}

export function sondar(/** @type {string} */ arquivo) {
  const r = rodar('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,r_frame_rate', '-of', 'json', arquivo], 30000);
  const j = JSON.parse(String(r.stdout || '{}'));
  const v = (j.streams ?? []).find((/** @type {any} */ s) => s.codec_type === 'video');
  const a = (j.streams ?? []).some((/** @type {any} */ s) => s.codec_type === 'audio');
  const [n, d] = String(v?.r_frame_rate ?? '0/1').split('/').map(Number);
  const dur = Number(j.format?.duration);
  return { duracao: Number.isFinite(dur) ? r3(dur) : null, largura: v?.width ?? null, altura: v?.height ?? null, fps: d ? Math.round((n / d) * 100) / 100 : null, audio: a };
}

/** Os instantes em que a cena muda (o corte), pelo detector de cena do ffmpeg. */
export function cortesDeCena(/** @type {string} */ arquivo, limiar = 0.3) {
  const r = rodar('ffmpeg', ['-hide_banner', '-nostdin', '-i', arquivo, '-an', '-vf', `scale=320:-2,select='gt(scene,${limiar})',metadata=print:file=-`, '-f', 'null', '-'], 600000);
  const tempos = [...String(r.stdout ?? '').matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1])).filter(Number.isFinite);
  return [...new Set(tempos.map(r3))].sort((a, b) => a - b);
}

/** Silêncios da fala (pausas e respiros). */
export function silencios(/** @type {string} */ arquivo) {
  const r = rodar('ffmpeg', ['-hide_banner', '-nostdin', '-i', arquivo, '-vn', '-af', 'silencedetect=noise=-35dB:d=0.35', '-f', 'null', '-'], 300000);
  const txt = String(r.stderr ?? '');
  const ini = [...txt.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const fim = [...txt.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return ini.map((de, i) => ({ de: r3(de), ate: r3(fim[i] ?? de) })).filter((s) => s.ate > s.de);
}

/** Tomadas a partir dos cortes: uma tomada curtíssima (flash de 1–2 quadros) junta com a seguinte. */
export function tomadasDosCortes(/** @type {number[]} */ cortes, /** @type {number} */ duracao, minimo = 0.2) {
  const marcas = [0, ...cortes.filter((c) => c > minimo && c < duracao - minimo), duracao];
  const out = [];
  for (let i = 0; i < marcas.length - 1; i += 1) {
    const de = marcas[i];
    const ate = marcas[i + 1];
    if (out.length && ate - de < minimo) { out[out.length - 1].ate = r3(ate); continue; }
    out.push({ de: r3(de), ate: r3(ate) });
  }
  return out;
}

/** Os instantes que viram quadro na folha: o meio de cada tomada, e mais um a cada 2 s nas longas. */
export function instantesDosQuadros(/** @type {Array<{ de: number, ate: number }>} */ tomadas, teto = 48) {
  const out = [];
  tomadas.forEach((tm, i) => {
    const dur = tm.ate - tm.de;
    const n = dur > 4 ? Math.min(4, Math.floor(dur / 2)) : 1;
    for (let k = 0; k < n; k += 1) out.push({ tomada: i + 1, t: r3(tm.de + (dur * (k + 0.5)) / n) });
  });
  if (out.length <= teto) return out;
  const passo = out.length / teto;
  return Array.from({ length: teto }, (_, i) => out[Math.floor(i * passo)]);
}

/** As palavras de um .vtt, com o tempo de início de cada linha. */
export function linhasDoVtt(/** @type {string} */ texto) {
  const out = [];
  for (const bloco of String(texto).replace(/\r/g, '').split(/\n{2,}/)) {
    const m = /(\d+:)?(\d+):(\d+(?:\.\d+)?)\s*-->\s*(\d+:)?(\d+):(\d+(?:\.\d+)?)/.exec(bloco);
    if (!m) continue;
    const s = (/** @type {string | undefined} */ h, /** @type {string} */ mi, /** @type {string} */ se) => Number(h ? h.slice(0, -1) : 0) * 3600 + Number(mi) * 60 + Number(se);
    const linhas = bloco.split('\n');
    const i = linhas.findIndex((l) => l.includes('-->'));
    const fala = linhas.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (fala) out.push({ de: s(m[1], m[2], m[3]), ate: s(m[4], m[5], m[6]), fala });
  }
  return out;
}

/** As folhas de quadros (6 por linha, até 24 por folha), em ordem: o número de cada quadro na folha é a sua ordem. */
function folhas(/** @type {string} */ arquivo, /** @type {Array<{ tomada: number, t: number }>} */ quadros, /** @type {string} */ dir, /** @type {number | null} */ largura, /** @type {number | null} */ altura) {
  const tmp = path.join(dir, 'quadros');
  fs.mkdirSync(tmp, { recursive: true });
  const w = (largura ?? 0) > (altura ?? 0) ? 320 : 216;
  quadros.forEach((q, i) => {
    rodar('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-ss', String(q.t), '-i', arquivo, '-frames:v', '1', '-vf', `scale=${w}:-2`, '-q:v', '4', path.join(tmp, `q_${String(i + 1).padStart(3, '0')}.jpg`)], 60000);
  });
  const geradas = [];
  for (let f = 0; f * 24 < quadros.length; f += 1) {
    const n = Math.min(24, quadros.length - f * 24);
    const colunas = Math.min(6, n);
    const linhas = Math.ceil(n / colunas);
    const saida = path.join(dir, `quadros-${f + 1}.jpg`);
    rodar('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-start_number', String(f * 24 + 1), '-i', path.join(tmp, 'q_%03d.jpg'), '-frames:v', '1', '-vf', `tile=${colunas}x${linhas}:padding=6:margin=6:color=black`, '-q:v', '3', saida], 60000);
    if (fs.existsSync(saida)) geradas.push(saida);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return geradas;
}

/**
 * Mede um vídeo mandado no chat e prepara a dissecação. Referência fica em `referencias/` (para imitar o jeito);
 * material vai para `assets/` (para usar no filme). Sem a pessoa dizer, é referência.
 * @param {{ arquivo: string, papel?: 'referencia' | 'material', nome?: string }} input @param {Contexto} c
 */
export async function analisar(input, c) {
  const pasta = c.project || c.cwd;
  if (!pasta || !fs.existsSync(pasta)) return { ok: false, lines: ['Abra um projeto no editor antes.'] };
  const origem = path.isAbsolute(String(input.arquivo ?? '')) ? String(input.arquivo) : path.resolve(pasta, String(input.arquivo ?? ''));
  if (!input.arquivo || !fs.existsSync(origem) || !fs.statSync(origem).isFile()) return { ok: false, usage: true, lines: [`Não achei o arquivo: ${input.arquivo ?? '(nenhum)'}`] };
  const papel = input.papel === 'material' ? 'material' : 'referencia';
  const ext = path.extname(origem).toLowerCase();
  const slug = limpo(input.nome || path.basename(origem, ext));
  const destDir = path.join(pasta, papel === 'material' ? 'assets' : 'referencias');
  fs.mkdirSync(destDir, { recursive: true });
  let destino = path.join(destDir, `${slug}${ext}`);
  if (path.resolve(origem) !== path.resolve(destino)) {
    if (fs.existsSync(destino) && fs.statSync(destino).size !== fs.statSync(origem).size) destino = path.join(destDir, `${slug}-${Date.now() % 100000}${ext}`);
    if (!fs.existsSync(destino)) fs.copyFileSync(origem, destino);
  }
  const rel = path.relative(pasta, destino).split(path.sep).join('/');

  if (IMAGEM.test(ext) || AUDIO.test(ext)) {
    const info = AUDIO.test(ext) ? sondar(destino) : null;
    return { ok: true, lines: [`${IMAGEM.test(ext) ? 'Imagem' : 'Áudio'} no projeto: ${rel}${info?.duracao ? ` · ${info.duracao} s` : ''}.`, IMAGEM.test(ext) ? 'Abra o arquivo para ver o que mostra.' : `Para as palavras: get asr --src ${rel}`], data: { src: rel, ...info } };
  }
  if (!VIDEO.test(ext)) return { ok: false, lines: [`${path.basename(origem)} não é vídeo, imagem nem áudio.`] };

  c.say?.('Medindo o vídeo…');
  const info = sondar(destino);
  if (!info.duracao) return { ok: false, lines: ['O ffprobe não leu a duração deste vídeo.'] };
  const cortes = cortesDeCena(destino);
  const tomadas = tomadasDosCortes(cortes, info.duracao);
  const pausas = info.audio ? silencios(destino) : [];
  const dir = path.join(pasta, '.mastercopy', 'analises', path.basename(destino, ext));
  fs.mkdirSync(dir, { recursive: true });
  c.say?.('Tirando os quadros…');
  const quadros = instantesDosQuadros(tomadas);
  const geradas = folhas(destino, quadros, dir, info.largura, info.altura);
  const vtt = destino.replace(/\.[^.]+$/, '.vtt');
  const fala = fs.existsSync(vtt) ? linhasDoVtt(fs.readFileSync(vtt, 'utf8')) : [];
  const falaDe = (/** @type {{ de: number, ate: number }} */ tm) => fala.filter((l) => l.de < tm.ate && l.ate > tm.de).map((l) => l.fala).join(' ');

  const metricas = {
    duracao: info.duracao,
    tomadas: tomadas.length,
    cortes_por_10s: r3((Math.max(0, tomadas.length - 1) / info.duracao) * 10),
    tomada_media: r3(info.duracao / tomadas.length),
    tomada_mais_longa: r3(Math.max(...tomadas.map((t) => t.ate - t.de))),
    pausas: pausas.length,
    pausa_media: pausas.length ? r3(pausas.reduce((s, p) => s + p.ate - p.de, 0) / pausas.length) : 0,
  };
  const partitura = {
    fonte: rel, papel, formato: info.largura && info.altura ? `${info.largura}x${info.altura}` : null, metricas,
    tomadas: tomadas.map((tm, i) => ({ n: i + 1, de: tm.de, ate: tm.ate, fala: falaDe(tm) || null, tipo: null, modo: null, mostra: null, texto_tela: null, efeito: null, som: null, transicao: null })),
    estilo: { legenda: null, textos: null, cores: null, fonte: null, zoom: null, ritmo: null, trilha: null, gancho: null },
  };
  // o som: efeitos, trilha e loudness, ligados aos cortes e às palavras
  let som = null;
  let somImg = null;
  if (info.audio) {
    c.say?.('Ouvindo o som…');
    try {
      som = ouvirArquivo(destino, { palavras: fs.existsSync(vtt) ? palavrasDoVtt(fs.readFileSync(vtt, 'utf8')) : [], cortes: tomadas.slice(1).map((t) => t.de) });
      fs.writeFileSync(path.join(dir, 'som.json'), JSON.stringify(som, null, 1));
      somImg = imagemDoSom(destino, path.join(dir, 'som.png'), som.duracao, tomadas.slice(1).map((t) => t.de), som.sons.map((s) => s.t));
      partitura.som = { loudness: som.loudness, metricas: som.metricas, trilha: som.trilha };
      for (const tm of partitura.tomadas) {
        const daqui = som.sons.filter((s) => s.t >= tm.de - 0.25 && s.t < tm.ate - 0.25);
        tm.som = daqui.length ? daqui.map((s) => s.tipo).join(' + ') : null;
        tm.sons_medidos = daqui.map((s) => ({ t: s.t, tipo: s.tipo, palavra: s.palavra?.texto ?? null }));
      }
    } catch (e) { som = null; c.say?.(`O som não foi lido: ${e instanceof Error ? e.message : e}`); }
  }
  fs.writeFileSync(path.join(dir, 'partitura.json'), JSON.stringify(partitura, null, 1));

  const indice = quadros.map((q, i) => `${i + 1}=t${q.tomada}@${q.t.toFixed(1)}s`).join(' · ');
  const L = [
    `# ${papel === 'material' ? 'Material' : 'Referência'}: ${rel}`,
    `${info.largura}×${info.altura} · ${info.duracao} s · ${info.fps ?? '?'} fps · ${info.audio ? 'com som' : 'sem som'}`,
    `Ritmo: ${metricas.tomadas} tomadas · ${metricas.cortes_por_10s} cortes a cada 10 s · tomada média ${metricas.tomada_media} s (a mais longa ${metricas.tomada_mais_longa} s) · ${metricas.pausas} pausas na fala${metricas.pausas ? ` (média ${metricas.pausa_media} s)` : ''}`,
    '', '## Tomadas',
    ...tomadas.map((tm, i) => `${String(i + 1).padStart(2, ' ')}. ${mmss(tm.de)}–${mmss(tm.ate)} (${(tm.ate - tm.de).toFixed(1)} s)${falaDe(tm) ? ` "${falaDe(tm).slice(0, 120)}"` : ''}`),
    ...(som ? ['', '## Som', ...linhasDoSom(som), ...(somImg ? [`Onda e espectro (cortes em vermelho, efeitos em amarelo): ${path.relative(pasta, somImg).split(path.sep).join('/')}`] : [])] : []),
    '', '## Folhas de quadros (6 por linha, em ordem; abra para ver)',
    ...geradas.map((g) => `- ${path.relative(pasta, g).split(path.sep).join('/')}`),
    `Quadro → tomada@tempo: ${indice}`,
    '',
    fala.length ? `Palavras: ${path.relative(pasta, vtt).split(path.sep).join('/')}` : `Sem as palavras: rode get asr --src ${rel} e chame analisar de novo para ligar a fala às tomadas.`,
    `Partitura para preencher: ${path.relative(pasta, path.join(dir, 'partitura.json')).split(path.sep).join('/')} (tipo, modo, mostra, texto_tela, efeito, som, transicao de cada tomada, e o estilo). Siga a skill mastercopy-dissecar.`,
  ];
  fs.writeFileSync(path.join(dir, 'analise.md'), L.join('\n'));
  return { ok: true, lines: L, data: { src: rel, info, metricas, tomadas, som, folhas: geradas.map((g) => path.relative(pasta, g).split(path.sep).join('/')), partitura: path.relative(pasta, path.join(dir, 'partitura.json')).split(path.sep).join('/') } };
}
