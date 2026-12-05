import fs from "node:fs";
import path from "node:path";
import { filmHtml, nomeDoArquivo } from "./filme.mjs";

/** Baixa cada arquivo do plano uma vez e grava film.html na pasta do projeto OpenFilm. */
export async function aplicarFilme(plano, { baixar, pasta }) {
  fs.mkdirSync(path.join(pasta, "assets"), { recursive: true });
  const prontos = new Map();
  let i = 0;
  const itens = [plano.base, ...(plano.inserts ?? []), ...(plano.sons ?? [])].filter((x) => x?.arquivo);
  for (const item of itens) {
    if (prontos.has(item.arquivo)) continue;
    const nome = `${i}-${nomeDoArquivo(item, i)}`;
    i += 1;
    try {
      const local = await baixar(item.arquivo, nome);
      const destino = path.join(pasta, "assets", nome);
      if (path.resolve(local) !== path.resolve(destino)) fs.copyFileSync(local, destino);
      prontos.set(item.arquivo, `assets/${nome}`);
    } catch (e) {
      prontos.set(item.arquivo, null);
      if (item === plano.base) throw e;
    }
  }
  if (!prontos.get(plano.base?.arquivo)) throw new Error("O vídeo do lip sync não entrou no filme.");
  const filme = filmHtml(plano, (item) => prontos.get(item?.arquivo) ?? null);
  fs.writeFileSync(path.join(pasta, "film.html"), filme.html);
  if (filme.vtt) fs.writeFileSync(path.join(pasta, "captions.vtt"), filme.vtt);
  return { avisos: filme.avisos, camadas: filme.camadas, pasta };
}
