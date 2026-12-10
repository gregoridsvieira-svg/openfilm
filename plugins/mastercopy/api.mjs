import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export class ErroPainel extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ErroPainel";
    this.status = status;
  }
}

export function criarApi(conexao, f = fetch) {
  const url = (caminho) => {
    if (!caminho.startsWith("/")) throw new ErroPainel("Endereço inválido do painel.", 400);
    return conexao().painel + caminho;
  };
  const cabecalhos = () => {
    const t = conexao().token;
    return { Accept: "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) };
  };
  const resposta = async (r) => {
    const j = await r.json().catch(() => null);
    if (r.status === 401) throw new ErroPainel("O app foi desconectado do painel. Conecte de novo.", 401);
    if (!r.ok && r.status !== 202) throw new ErroPainel(String(j?.erro ?? j?.message ?? `O painel respondeu ${r.status}.`), r.status);
    return j;
  };
  return {
    async get(caminho, params = {}) {
      const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();
      return resposta(await f(url(caminho) + (q ? `?${q}` : ""), { headers: cabecalhos() }));
    },
    async post(caminho, corpo) {
      const r = await f(url(caminho), { method: "POST", headers: { ...cabecalhos(), "Content-Type": "application/json" }, body: JSON.stringify(corpo ?? {}) });
      return { status: r.status, dados: await resposta(r) };
    },
    async del(caminho, corpo) {
      const r = await f(url(caminho), { method: "DELETE", headers: { ...cabecalhos(), "Content-Type": "application/json" }, body: JSON.stringify(corpo ?? {}) });
      return resposta(r);
    },
    async enviarArquivo(caminho, arquivo, campos) {
      const fd = new FormData();
      fd.append("video", new Blob([fs.readFileSync(arquivo)]), path.basename(arquivo));
      for (const [k, v] of Object.entries(campos)) fd.append(k, v);
      const r = await f(url(caminho), { method: "POST", headers: cabecalhos(), body: fd });
      return resposta(r);
    },
    async baixar(caminho, destino, { substituir = false } = {}) {
      if (!substituir && fs.existsSync(destino) && fs.statSync(destino).size > 0) return destino;
      if (!/^\/api\/desktop\/arquivo\/(lipsync|audio|avatar|drive|miniatura|geracao|fala-capa|peca-capa)\/\d+$/.test(caminho)) throw new ErroPainel("Arquivo fora do acervo do painel.", 400);
      const r = await f(url(caminho), { headers: { ...cabecalhos(), Accept: "*/*" } });
      if (!r.ok || !r.body) {
        if (r.status === 401) throw new ErroPainel("O app foi desconectado do painel. Conecte de novo.", 401);
        throw new ErroPainel(`O painel não entregou o arquivo (HTTP ${r.status}).`, r.status);
      }
      fs.mkdirSync(path.dirname(destino), { recursive: true });
      const parcial = `${destino}.parcial`;
      try {
        await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(parcial));
        if (!fs.statSync(parcial).size) throw new ErroPainel("O arquivo veio vazio.", 502);
        fs.renameSync(parcial, destino);
      } finally {
        fs.rmSync(parcial, { force: true });
      }
      return destino;
    },
  };
}
