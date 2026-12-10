// @ts-check
/**
 * Motion além dos modelos de página: composições do HyperFrames (tocam ao vivo pelo hf-ponte.js e renderizam no
 * HyperFrames quando precisa) e composições do Remotion (renderizam em .webm com transparência e entram como clipe).
 * Tudo roda no computador da pessoa, com o Node dela (npx); o primeiro uso baixa o pacote.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {{ project: string | null, cwd: string, say?: (line: string) => void }} Contexto */

export const HYPERFRAMES = 'hyperframes@0.9.107';
const KIT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'paginas', 'mc');
const limpo = (/** @type {unknown} */ s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 48);

/** Roda um comando do Node (npx, npm) e devolve a saída; diz as linhas que importam enquanto roda. */
export function rodar(/** @type {string} */ cmd, /** @type {string[]} */ args, /** @type {{ cwd: string, say?: (l: string) => void, minutos?: number }} */ o) {
  const win = process.platform === 'win32';
  return new Promise((resolve) => {
    const filho = spawn(win ? `${cmd}.cmd` : cmd, win ? args.map((a) => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)) : args,
      { cwd: o.cwd, shell: win, windowsHide: true, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
    let saida = '';
    const ler = (/** @type {Buffer} */ b) => {
      const txt = b.toString();
      saida += txt;
      for (const l of txt.split(/\r?\n/)) if (/render|encoded|rendered|frame|error|erro|✓|⚠|passed|failed/i.test(l) && l.trim()) o.say?.(l.trim().slice(0, 160));
    };
    filho.stdout.on('data', ler);
    filho.stderr.on('data', ler);
    const fim = setTimeout(() => { filho.kill(); saida += '\n(parou: passou do tempo)'; }, (o.minutos ?? 15) * 60000);
    filho.on('error', (e) => { clearTimeout(fim); resolve({ codigo: -1, saida: `${saida}\n${e.message}. O Node (npx) precisa estar instalado neste computador.` }); });
    filho.on('close', (codigo) => { clearTimeout(fim); resolve({ codigo: codigo ?? -1, saida }); });
  });
}

const ultimas = (/** @type {string} */ s, n = 30) => s.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean).slice(-n);

function pastaDo(/** @type {Contexto} */ c) {
  const p = c.project || c.cwd;
  if (!p || !fs.existsSync(p)) throw new Error('Abra um projeto no editor antes.');
  return p;
}

/**
 * Uma composição do HyperFrames em motion/<nome>/: `novo` (do modelo, com o GSAP e a ponte na pasta), `conferir`
 * (o check do HyperFrames: texto pequeno, frase sem tempo de leitura, sobreposição) e `render` (.webm com transparência
 * em assets/, para quando a página ao vivo não basta).
 * @param {{ acao: 'novo' | 'conferir' | 'render', nome: string, modelo?: string }} input @param {Contexto} c
 */
export async function hyperframes(input, c) {
  try {
    const pasta = pastaDo(c);
    const nome = limpo(input.nome);
    if (!nome) return { ok: false, usage: true, lines: ['Dê um nome à composição (ex.: gancho-numero).'] };
    const dir = path.join(pasta, 'motion', nome);
    const rel = `motion/${nome}`;
    if (input.acao === 'novo') {
      const modelo = limpo(input.modelo || 'gancho');
      const origem = path.join(KIT, 'hyperframes', modelo);
      if (!fs.existsSync(origem)) return { ok: false, usage: true, lines: [`Não há o modelo ${modelo}. Modelos: ${fs.readdirSync(path.join(KIT, 'hyperframes')).join(', ')}.`] };
      if (fs.existsSync(path.join(dir, 'index.html'))) return { ok: false, lines: [`${rel}/index.html já existe: mude esse, ou dê outro nome.`] };
      fs.mkdirSync(dir, { recursive: true });
      fs.cpSync(origem, dir, { recursive: true });
      fs.copyFileSync(path.join(KIT, 'gsap.min.js'), path.join(dir, 'gsap.min.js'));
      fs.copyFileSync(path.join(KIT, 'hf-ponte.js'), path.join(dir, 'hf-ponte.js'));
      return { ok: true, lines: [`Composição em ${rel}/index.html (do modelo ${modelo}), com o GSAP e a ponte ao lado.`, `No filme: <iframe id="${nome}" src="${rel}/index.html" at="…"></iframe> (o tamanho e a duração vêm da raiz: data-width, data-height, data-duration).`, 'Mude os textos, as cenas e a timeline; a ponte fica como o último script.'], data: { src: `${rel}/index.html` } };
    }
    if (!fs.existsSync(path.join(dir, 'index.html'))) return { ok: false, lines: [`Não há ${rel}/index.html. Crie com acao novo.`] };
    for (const f of ['gsap.min.js', 'hf-ponte.js']) if (!fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(KIT, f), path.join(dir, f));
    if (input.acao === 'conferir') {
      c.say?.(`Conferindo ${rel} no HyperFrames…`);
      const r = await rodar('npx', ['--yes', HYPERFRAMES, 'check', rel], { cwd: pasta, say: c.say, minutos: 6 });
      return { ok: r.codigo === 0, lines: ultimas(r.saida, 40) };
    }
    if (input.acao === 'render') {
      fs.mkdirSync(path.join(pasta, 'assets'), { recursive: true });
      const saida = `assets/motion-${nome}.webm`;
      c.say?.(`Renderizando ${rel} no HyperFrames (com transparência)…`);
      const r = await rodar('npx', ['--yes', HYPERFRAMES, 'render', rel, '--format', 'webm', '-o', saida, '--quiet'], { cwd: pasta, say: c.say, minutos: 20 });
      const ok = r.codigo === 0 && fs.existsSync(path.join(pasta, saida));
      return { ok, lines: ok ? [`Pronto: ${saida} (VP9 com transparência). Ponha como <video src="${saida}" at="…"> na faixa de textos, no lugar do iframe.`] : ['O render não terminou:', ...ultimas(r.saida, 25)], data: ok ? { src: saida } : undefined };
    }
    return { ok: false, usage: true, lines: ['acao: novo, conferir ou render.'] };
  } catch (e) { return { ok: false, lines: [e instanceof Error ? e.message : String(e)] }; }
}

/**
 * Composições do Remotion em remotion/ do projeto: `novo` (o projeto do time, com as dependências) e `render`
 * (uma composição, com props, em assets/remotion-<nome>.webm com transparência).
 * @param {{ acao: 'novo' | 'render', composicao?: string, props?: Record<string, unknown>, nome?: string }} input @param {Contexto} c
 */
export async function remotion(input, c) {
  try {
    const pasta = pastaDo(c);
    const dir = path.join(pasta, 'remotion');
    if (input.acao === 'novo' || !fs.existsSync(path.join(dir, 'package.json'))) {
      if (!fs.existsSync(path.join(dir, 'package.json'))) fs.cpSync(path.join(KIT, 'remotion'), dir, { recursive: true });
      if (input.acao === 'novo' && fs.existsSync(path.join(dir, 'node_modules', 'remotion'))) return { ok: true, lines: ['O projeto Remotion já está em remotion/ (src/Raiz.tsx lista as composições).'] };
    }
    if (!fs.existsSync(path.join(dir, 'node_modules', 'remotion'))) {
      c.say?.('Instalando o Remotion no projeto (só a primeira vez; uns minutos)…');
      const r = await rodar('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir, say: c.say, minutos: 15 });
      if (r.codigo !== 0) return { ok: false, lines: ['A instalação do Remotion falhou:', ...ultimas(r.saida, 20)] };
    }
    if (input.acao === 'novo') return { ok: true, lines: ['Projeto Remotion em remotion/: as composições ficam em src/ e se registram em src/Raiz.tsx (fundo transparente, 1080×1920, 30 fps).', 'Renderize com acao render, composicao e props.'] };
    if (input.acao !== 'render') return { ok: false, usage: true, lines: ['acao: novo ou render.'] };
    const comp = String(input.composicao ?? '').replace(/[^\w-]/g, '');
    if (!comp) return { ok: false, usage: true, lines: ['Diga a composicao (o id em src/Raiz.tsx).'] };
    const nome = limpo(input.nome || comp);
    const props = path.join(pasta, '.mastercopy', `remotion-${nome}.json`);
    fs.mkdirSync(path.dirname(props), { recursive: true });
    fs.writeFileSync(props, JSON.stringify(input.props ?? {}));
    fs.mkdirSync(path.join(pasta, 'assets'), { recursive: true });
    const saida = path.join(pasta, 'assets', `remotion-${nome}.webm`);
    c.say?.(`Renderizando ${comp} no Remotion…`);
    const r = await rodar('npx', ['remotion', 'render', 'src/index.ts', comp, saida, '--codec=vp9', '--pixel-format=yuva420p', '--image-format=png', `--props=${props}`], { cwd: dir, say: c.say, minutos: 20 });
    const ok = r.codigo === 0 && fs.existsSync(saida);
    const rel = `assets/remotion-${nome}.webm`;
    return { ok, lines: ok ? [`Pronto: ${rel} (VP9 com transparência). Ponha como <video src="${rel}" at="…"> na faixa de textos.`] : ['O render não terminou:', ...ultimas(r.saida, 25)], data: ok ? { src: rel } : undefined };
  } catch (e) { return { ok: false, lines: [e instanceof Error ? e.message : String(e)] }; }
}
