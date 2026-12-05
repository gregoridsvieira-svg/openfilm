import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PAINEL_PADRAO = "https://painel.mastercopy.online";

export function normalizarPainel(url) {
  const u = String(url ?? "").trim().replace(/\/+$/, "");
  if (!u) return PAINEL_PADRAO;
  if (!/^https?:\/\//i.test(u)) return `https://${u}`;
  return u;
}

function arquivo() {
  const base = process.env.APPDATA || path.join(os.homedir(), ".config");
  return path.join(base, "mastercopy-openfilm", "conexao.json");
}

export function lerConexao() {
  try {
    const d = JSON.parse(fs.readFileSync(arquivo(), "utf8"));
    return {
      painel: normalizarPainel(d.painel),
      token: typeof d.token === "string" && d.token ? d.token : null,
      usuario: d.usuario ?? null,
      equipe: d.equipe ?? null,
    };
  } catch {
    return { painel: PAINEL_PADRAO, token: null, usuario: null, equipe: null };
  }
}

export function gravarConexao(c) {
  const destino = arquivo();
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const atual = lerConexao();
  const proximo = {
    painel: normalizarPainel(c.painel ?? atual.painel),
    token: c.token === undefined ? atual.token : c.token,
    usuario: c.usuario === undefined ? atual.usuario : c.usuario,
    equipe: c.equipe === undefined ? atual.equipe : c.equipe,
  };
  fs.writeFileSync(destino, JSON.stringify(proximo), { mode: 0o600 });
  return proximo;
}

export function estadoDe(c) {
  return { conectado: !!c.token, painel: c.painel, usuario: c.usuario, equipe: c.equipe };
}
