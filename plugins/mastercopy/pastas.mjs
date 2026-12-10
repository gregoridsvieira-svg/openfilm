// @ts-check
/**
 * As quatro pastas da Library, uma vez por computador. A pessoa organiza dentro delas.
 * O filme só recebe uma cópia quando o arquivo entra na timeline.
 */
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const aqui = path.dirname(fileURLToPath(import.meta.url));

async function raizDaLibrary() {
  try {
    return (await import("openfilm/kernel/locations")).savedRoot();
  } catch {
    const checkout = path.resolve(aqui, "..", "..", "packages", "openfilm", "src", "locations.mjs");
    const pacote = path.resolve(aqui, "..", "..", "src", "locations.mjs");
    const arquivo = existsSync(checkout) ? checkout : pacote;
    return (await import(pathToFileURL(arquivo).href)).savedRoot();
  }
}

export const PASTAS = ["Referências", "Avatares", "Vozes", "Brolls"];

/** Onde cada arquivo do painel fica. */
export function pastaDoTipo(tipo) {
  if (tipo === "audio") return "Vozes";
  if (tipo === "avatar" || tipo === "lipsync") return "Avatares";
  if (tipo === "peca" || tipo === "referencia") return "Referências";
  return "Brolls";
}

export async function garantirPastas() {
  const raiz = await raizDaLibrary();
  for (const nome of PASTAS) await mkdir(path.join(raiz, nome), { recursive: true });
  return raiz;
}
