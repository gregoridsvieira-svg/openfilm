import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { filmHtml, nomeDoArquivo } from "./filme.mjs";

function duracaoDoArquivo(arquivo) {
  try {
    const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", arquivo], { encoding: "utf8", timeout: 20000 });
    const n = Number(String(r.stdout ?? "").trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}

/** Baixa cada arquivo do plano uma vez e grava film.html na pasta do projeto OpenFilm. */
export async function aplicarFilme(plano, { baixar, pasta }) {
  fs.mkdirSync(path.join(pasta, "assets"), { recursive: true });
  const prontos = new Map();
  const duracoes = new Map();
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
      const relativo = `assets/${nome}`;
      duracoes.set(relativo, duracaoDoArquivo(destino));
      prontos.set(item.arquivo, relativo);
    } catch (e) {
      prontos.set(item.arquivo, null);
      if (item === plano.base) throw e;
    }
  }
  if (!prontos.get(plano.base?.arquivo)) throw new Error("O vídeo do lip sync não entrou no filme.");
  const filme = filmHtml(plano, (item) => prontos.get(item?.arquivo) ?? null, (src) => duracoes.get(src) ?? null);
  fs.writeFileSync(path.join(pasta, "film.html"), filme.html);
  if (filme.vtt) {
    /* as palavras ao lado do vídeo da fala, com o mesmo nome: o Studio cria a faixa de legenda sozinho */
    const base = prontos.get(plano.base.arquivo);
    fs.writeFileSync(path.join(pasta, base.replace(/\.[^./]+$/, "") + ".vtt"), filme.vtt);
  }
  return { avisos: filme.avisos, camadas: filme.camadas, pasta };
}
