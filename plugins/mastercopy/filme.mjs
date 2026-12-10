/** O plano do painel (tempos em µs) vira um film.html do OpenFilm. Nada aqui pede a edição. */

const seg = (us) => {
  const n = Number(us);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n / 1000) / 1000);
};

export function segundos(us) {
  return seg(us).toFixed(3);
}

export function emFaixas(itens) {
  const faixas = [];
  for (const it of [...itens].sort((a, b) => a.t_start_us - b.t_start_us)) {
    const f = faixas.find((l) => (l.at(-1)?.t_end_us ?? -1) <= it.t_start_us);
    if (f) f.push(it);
    else faixas.push([it]);
  }
  return faixas;
}

/** Caixa da mídia. A ficha e a timeline usam os mesmos nomes. */
export function caixa(modo, W, H) {
  if (modo === "canto" || modo === "flutuante") {
    const margem = Math.round(Math.min(W, H) * 0.04);
    const w = Math.round(W * 0.42);
    const h = Math.round(H * 0.28);
    const esquerda = modo === "flutuante";
    return {
      left: esquerda ? margem : W - margem - w,
      top: H - margem - h,
      width: w,
      height: h,
      fit: modo === "canto" ? "contain" : "cover",
      camada: "frente",
    };
  }
  if (modo === "dividida" || modo === "dividida_cima") {
    const h = Math.round(H / 2);
    return { left: 0, top: modo === "dividida_cima" ? 0 : H - h, width: W, height: h, fit: "cover", camada: "fundo" };
  }
  return null;
}

/** Onde o rosto fica enquanto a mídia está na tela. "oculto" tira o rosto; null deixa o quadro inteiro. */
export function rostoNoModo(modo, W, H) {
  const h = Math.round(H / 2);
  if (modo === "dividida") return { left: 0, top: 0, width: W, height: h, fit: "cover" };
  if (modo === "dividida_cima") return { left: 0, top: H - h, width: W, height: h, fit: "cover" };
  if (modo === "janela") {
    const w = Math.round(W * 0.36);
    const alt = Math.round(w * 1.3);
    return { left: W - w - 36, top: Math.round(H * 0.07), width: w, height: alt, fit: "cover" };
  }
  if (modo === "cheio" || modo === "zoom" || modo === "deslize") return "oculto";
  return null;
}

function mudaORosto(modo) {
  return rostoNoModo(modo, 2, 2) != null;
}

function fatiasDoRosto(trecho, inserts) {
  const ini = trecho.t_start_us;
  const fim = trecho.t_end_us;
  const marcas = [ini, fim];
  for (const ins of inserts) {
    if (!mudaORosto(ins.modo) || !(ins.t_end_us > ini) || !(ins.t_start_us < fim)) continue;
    if (ins.t_start_us > ini) marcas.push(ins.t_start_us);
    if (ins.t_end_us < fim) marcas.push(ins.t_end_us);
  }
  const pontos = [...new Set(marcas)].sort((a, b) => a - b);
  const fatias = [];
  for (let i = 0; i < pontos.length - 1; i++) {
    const a = pontos[i];
    const b = pontos[i + 1];
    if (!(b > a)) continue;
    const meio = (a + b) / 2;
    const cobre = inserts.find((ins) => mudaORosto(ins.modo) && ins.t_start_us <= meio && ins.t_end_us >= meio);
    fatias.push({ ...trecho, t_start_us: a, t_end_us: b, src_in_us: (trecho.src_in_us ?? 0) + (a - ini), modoRosto: cobre?.modo ?? null });
  }
  return fatias.length ? fatias : [trecho];
}

export function srtParaVtt(srt) {
  const corpo = String(srt ?? "").trim().replace(/\r\n/g, "\n");
  if (!corpo) return "";
  const cues = corpo.split(/\n{2,}/).map((bloco) => {
    const linhas = bloco.split("\n");
    const i = linhas.findIndex((l) => l.includes("-->"));
    if (i < 0) return "";
    const tempo = linhas[i].replace(/,/g, ".");
    const texto = linhas.slice(i + 1).join("\n").trim();
    return texto ? `${tempo}\n${texto}` : "";
  }).filter(Boolean);
  return cues.length ? `WEBVTT\n\n${cues.join("\n\n")}\n` : "";
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function nomeSeguro(nome, i) {
  const limpo = String(nome ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80);
  return limpo || `arquivo-${i}`;
}

function ehImagem(item) {
  const tipo = String(item.tipo ?? "").toLowerCase();
  const nome = String(item.nome_arquivo ?? "").toLowerCase();
  return tipo === "imagem" || tipo === "image" || /\.(png|jpe?g|webp|gif)$/.test(nome);
}

function fragmento(item, imagem, teto) {
  const ini = seg(item.src_in_us ?? 0);
  const dur = seg(item.t_end_us) - seg(item.t_start_us);
  let fim = imagem ? Math.max(dur, 0.001) : ini + Math.max(dur, 0.001);
  if (Number.isFinite(teto) && teto > 0.05) {
    const limite = Math.max(0.05, teto - 0.02);
    if (ini >= limite) fim = Math.min(ini + 0.05, teto - 0.001);
    else fim = Math.min(fim, limite);
  }
  if (imagem) return `#t=0,${Math.max(fim, 0.001).toFixed(3)}`;
  return `#t=${Math.min(ini, fim - 0.001).toFixed(3)},${fim.toFixed(3)}`;
}

function fadeDe(item) {
  const inn = seg(item.fade_in_us);
  const out = seg(item.fade_out_us);
  if (inn <= 0 && out <= 0) return "";
  return ` overrides="${esc(JSON.stringify([{ fade: [inn, out] }]))}"`;
}

function estiloCaixa(box) {
  if (!box) return "";
  return ` style="left: ${box.left}px; top: ${box.top}px; width: ${box.width}px; height: ${box.height}px; object-fit: ${box.fit}"`;
}

/**
 * @param {object} plano
 * @param {(item: object, i: number) => string | null} arquivoDe caminho relativo já baixado, ou null se faltou
 */
export function filmHtml(plano, arquivoDe, duracaoDe = () => null) {
  const W = plano.largura || 1080;
  const H = plano.altura || 1920;
  const avisos = [...(plano.avisos ?? [])];
  let n = 0;
  const clip = (tag, attrs) => (tag === "img" ? `<img${attrs}>` : `<${tag}${attrs}></${tag}>`);

  const aroll = (plano.aroll ?? []).map((t) => ({ ...t }));
  for (const tr of plano.transicoes ?? []) {
    const de = aroll[tr.de];
    const para = aroll[tr.de + 1];
    if (!de || !para || !(seg(tr.duration_us) > 0)) {
      avisos.push("Uma transição não achou os dois trechos da fala.");
      continue;
    }
    de.fade_out_us = Math.max(de.fade_out_us ?? 0, tr.duration_us);
    para.fade_in_us = Math.max(para.fade_in_us ?? 0, tr.duration_us);
    avisos.push("A transição da fala entrou como fade no corte. O OpenFilm não cruza dois clipes na mesma faixa.");
  }

  const fala = [];
  for (const t of aroll) {
    if (!(t.t_end_us > t.t_start_us)) continue;
    for (const fatia of fatiasDoRosto(t, plano.inserts ?? [])) {
      if (rostoNoModo(fatia.modoRosto, W, H) === "oculto") continue;
      const src = arquivoDe(plano.base, n);
      if (!src) continue;
      const id = `fala-${fala.length + 1}`;
      const frag = fragmento({ ...fatia, nome_arquivo: plano.base?.nome_arquivo }, false, duracaoDe(src));
      if (duracaoDe(src) && frag !== fragmento({ ...fatia, nome_arquivo: plano.base?.nome_arquivo }, false)) avisos.push("Um trecho da fala passava do fim do arquivo e foi encurtado.");
      const box = rostoNoModo(fatia.modoRosto, W, H);
      fala.push(clip("video", ` id="${id}" src="${esc(src + frag)}" at="${segundos(fatia.t_start_us)}"${estiloCaixa(box === "oculto" ? null : box)}${fadeDe(fatia)}`));
      n += 1;
    }
  }

  const frente = [];
  const fundo = [];
  const montarBroll = (itens, destino) => {
  const brolls = destino;
  for (const faixa of emFaixas(itens)) {
    const linhas = [];
    for (const item of faixa) {
      const src = arquivoDe(item, n);
      n += 1;
      if (!src) { avisos.push(`Mídia ${item.nome_arquivo ?? item.ref} ficou de fora.`); continue; }
      const img = ehImagem(item);
      const box = caixa(item.modo, W, H);
      const tag = img ? "img" : "video";
      const som = img ? "" : ` volume="0"`;
      const frag = fragmento(item, img, duracaoDe(src));
      if (!img && duracaoDe(src) && frag !== fragmento(item, false)) avisos.push("Um b-roll passava do fim do arquivo e foi encurtado.");
      linhas.push(clip(tag, ` id="broll-${linhas.length + 1}-${brolls.length + 1}" src="${esc(src + frag)}" at="${segundos(item.t_start_us)}"${som}${estiloCaixa(box)}${fadeDe(item)}`));
    }
    if (linhas.length) brolls.push(linhas);
  }
  };
  const inserts = plano.inserts ?? [];
  montarBroll(inserts.filter((item) => caixa(item.modo, W, H)?.camada === "frente"), frente);
  montarBroll(inserts.filter((item) => caixa(item.modo, W, H)?.camada !== "frente"), fundo);
  const brolls = [...frente, ...fundo];

  const sons = { sfx: [], music: [] };
  for (const papel of ["sfx", "music"]) {
    for (const faixa of emFaixas((plano.sons ?? []).filter((s) => (s.papel ?? "sfx") === papel))) {
      const linhas = [];
      for (const item of faixa) {
        const src = arquivoDe(item, n);
        n += 1;
        if (!src) { avisos.push(`Som ${item.nome_arquivo ?? item.ref} ficou de fora.`); continue; }
        let volume = typeof item.volume === "number" ? item.volume : 1;
        if (Array.isArray(item.curva) && item.curva.length >= 2) {
          volume = item.curva[Math.floor(item.curva.length / 2)].volume ?? volume;
          avisos.push("Uma curva de volume entrou como um nível só.");
        }
        const frag = fragmento(item, false, duracaoDe(src));
        if (duracaoDe(src) && frag !== fragmento(item, false)) avisos.push("Um som passava do fim do arquivo e foi encurtado.");
        linhas.push(clip("audio", ` id="${papel}-${linhas.length + 1}-${sons[papel].length + 1}" src="${esc(src + frag)}" at="${segundos(item.t_start_us)}" volume="${Number(volume).toFixed(3)}"${fadeDe(item)}`));
      }
      if (linhas.length) sons[papel].push(linhas);
    }
  }

  const faixas = [];
  if (plano.legenda_srt && srtParaVtt(plano.legenda_srt)) {
    faixas.push(`<section>\n  <track src="captions.vtt" kind="captions" srclang="pt" label="Português">\n</section>`);
  }
  for (const linhas of frente) faixas.push(`<section>\n  ${linhas.join("\n  ")}\n</section>`);
  if (fala.length) faixas.push(`<section>\n  ${fala.join("\n  ")}\n</section>`);
  for (const linhas of fundo) faixas.push(`<section>\n  ${linhas.join("\n  ")}\n</section>`);
  for (const papel of ["sfx", "music"]) {
    for (const linhas of sons[papel]) faixas.push(`<section>\n  ${linhas.join("\n  ")}\n</section>`);
  }

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${W}, height=${H}">
</head>
<body>
${faixas.join("\n")}
</body>
</html>
`;
  return { html, vtt: srtParaVtt(plano.legenda_srt), avisos: [...new Set(avisos)], camadas: fala.length + brolls.reduce((s, f) => s + f.length, 0) + sons.sfx.reduce((s, f) => s + f.length, 0) + sons.music.reduce((s, f) => s + f.length, 0) };
}

export function nomeDoArquivo(item, i) {
  return nomeSeguro(item?.nome_arquivo, i);
}
