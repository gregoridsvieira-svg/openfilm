// @ts-check
/**
 * O original desce uma vez para a pasta certa. A reprodução seguinte abre o arquivo do disco.
 * Se a marca do painel mudou, avisa. Não baixa de novo o que já está igual.
 */
import fs from "node:fs";
import path from "node:path";
import { garantirPastas, pastaDoTipo, PASTAS } from "./pastas.mjs";

const INDICE = ".mastercopy-acervo.json";
const voo = new Map();

export function nomeSeguro(nome, id) {
  const base = path.basename(String(nome || "")).replace(/[^\w.\- ]+/g, "-").replace(/^\.+/, "").trim().slice(0, 80);
  const arquivo = base && base !== "-" ? base : "arquivo";
  const ext = path.extname(arquivo);
  const tronco = ext ? arquivo.slice(0, -ext.length) : arquivo;
  return `${tronco}-${id}${ext}`;
}

/** pronto: o arquivo local serve. novo: há versão no painel, o arquivo local continua. baixar: ainda não está no PC. */
export function decidir(registro, hash, existe) {
  if (!registro || !existe) return "baixar";
  if (hash && registro.hash && registro.hash !== hash) return "novo";
  return "pronto";
}

function lerIndice(raiz) {
  try { return JSON.parse(fs.readFileSync(path.join(raiz, INDICE), "utf8")); } catch { return {}; }
}

function gravarIndice(raiz, indice) {
  const destino = path.join(raiz, INDICE);
  const parcial = `${destino}.parcial`;
  fs.writeFileSync(parcial, JSON.stringify(indice));
  fs.renameSync(parcial, destino);
}

export function chaveDe(tipo, id) {
  return `${tipo}:${id}`;
}

export function caminhoDentro(raiz, relativo) {
  const abs = path.resolve(raiz, relativo);
  const ok = PASTAS.some((nome) => abs === path.resolve(raiz, nome) || abs.startsWith(path.resolve(raiz, nome) + path.sep));
  if (!ok) throw new Error("Arquivo fora das pastas da Library.");
  return abs;
}

/**
 * @param {{ baixar: (arquivo: string, destino: string) => Promise<string> }} api
 * @param {{ tipo: string, id: number, nome?: string, hash?: string | null, arquivo: string }} item
 */
export async function guardar(api, item, { atualizar = false } = {}) {
  const chave = chaveDe(item.tipo, item.id);
  if (voo.has(chave)) return voo.get(chave);
  const pedido = guardarAgora(api, item, atualizar).finally(() => voo.delete(chave));
  voo.set(chave, pedido);
  return pedido;
}

async function guardarAgora(api, item, atualizar = false) {
  const raiz = await garantirPastas();
  const indice = lerIndice(raiz);
  const chave = chaveDe(item.tipo, item.id);
  const registro = indice[chave];
  const existe = !!(registro && fs.existsSync(caminhoDentro(raiz, registro.relativo)) && fs.statSync(caminhoDentro(raiz, registro.relativo)).size > 0);
  const acao = decidir(registro, item.hash || "", existe);
  if (acao === "novo" && atualizar) {
    /* a versão do painel mudou (um áudio refeito, um b-roll trocado): o mesmo arquivo desce de novo no lugar */
    const destino = caminhoDentro(raiz, registro.relativo);
    await api.baixar(item.arquivo, destino, { substituir: true });
    indice[chave] = { ...registro, hash: item.hash || null };
    gravarIndice(raiz, indice);
    return { acao: "atualizado", relativo: registro.relativo, caminho: destino, hash: indice[chave].hash };
  }
  if (acao !== "baixar") {
    return { acao, relativo: registro.relativo, caminho: caminhoDentro(raiz, registro.relativo), hash: registro.hash };
  }
  const pasta = pastaDoTipo(item.tipo);
  const relativo = path.join(pasta, nomeSeguro(item.nome, item.id));
  const destino = caminhoDentro(raiz, relativo);
  await api.baixar(item.arquivo, destino);
  indice[chave] = { tipo: item.tipo, id: item.id, hash: item.hash || null, relativo: relativo.split(path.sep).join("/") };
  gravarIndice(raiz, indice);
  return { acao: "baixado", relativo: indice[chave].relativo, caminho: destino, hash: indice[chave].hash };
}

export async function listar() {
  const raiz = await garantirPastas();
  const indice = lerIndice(raiz);
  return Object.values(indice).filter((r) => {
    try { return fs.existsSync(caminhoDentro(raiz, r.relativo)); } catch { return false; }
  }).map((r) => ({ tipo: r.tipo, id: r.id, hash: r.hash, relativo: r.relativo }));
}

export async function arquivoLocal(tipo, id) {
  const raiz = await garantirPastas();
  const registro = lerIndice(raiz)[chaveDe(tipo, id)];
  if (!registro) return null;
  const caminho = caminhoDentro(raiz, registro.relativo);
  if (!fs.existsSync(caminho) || !fs.statSync(caminho).size) return null;
  return { caminho, hash: registro.hash, relativo: registro.relativo };
}

/** O link /api/desktop/arquivo/{tipo}/{id} já guardado, se houver. */
export async function caminhoDoLink(arquivo) {
  const m = /^\/api\/desktop\/arquivo\/(lipsync|audio|avatar|drive|geracao)\/(\d+)$/.exec(String(arquivo || ""));
  if (!m) return null;
  const local = await arquivoLocal(m[1], Number(m[2]));
  return local?.caminho ?? null;
}
