import test from "node:test";
import assert from "node:assert/strict";
import { caixa, emFaixas, filmHtml, segundos, srtParaVtt } from "./filme.mjs";

test("segundos em três casas", () => {
  assert.equal(segundos(1_500_000), "1.500");
});

test("canto ocupa o canto de baixo e dividida ocupa metade", () => {
  const canto = caixa("canto", 1080, 1920);
  assert.ok(canto.left > 500 && canto.top > 1000);
  assert.equal(caixa("cheio", 1080, 1920), null);
  assert.equal(caixa("dividida_cima", 1080, 1920).top, 0);
});

test("b-rolls que se cruzam vão para faixas diferentes", () => {
  const faixas = emFaixas([
    { t_start_us: 0, t_end_us: 2_000_000 },
    { t_start_us: 1_000_000, t_end_us: 3_000_000 },
    { t_start_us: 2_000_000, t_end_us: 4_000_000 },
  ]);
  assert.equal(faixas.length, 2);
  assert.equal(faixas[0].length, 2);
});

test("srt vira webvtt", () => {
  const vtt = srtParaVtt("1\n00:00:01,000 --> 00:00:02,200\nO cravo\n");
  assert.match(vtt, /^WEBVTT/);
  assert.match(vtt, /00:00:01.000 --> 00:00:02.200/);
});

test("o plano vira faixas: legenda e b-roll por cima da fala", () => {
  const plano = {
    largura: 1080, altura: 1920,
    base: { arquivo: "/api/desktop/arquivo/lipsync/9", nome_arquivo: "lipsync-9.mp4" },
    aroll: [
      { src_in_us: 0, t_start_us: 0, t_end_us: 2_000_000 },
      { src_in_us: 2_000_000, t_start_us: 2_000_000, t_end_us: 4_000_000 },
    ],
    inserts: [{ ref: "drive:3", arquivo: "/api/desktop/arquivo/drive/3", nome_arquivo: "cravo.jpg", tipo: "imagem", modo: "canto", t_start_us: 500_000, t_end_us: 2_000_000 }],
    sons: [{ arquivo: "/api/desktop/arquivo/drive/8", nome_arquivo: "whoosh.wav", papel: "sfx", volume: 0.6, t_start_us: 500_000, t_end_us: 900_000 }],
    legenda_srt: "1\n00:00:00,100 --> 00:00:01,100\nOlha\n",
    transicoes: [{ de: 0, duration_us: 200_000 }],
  };
  const nomes = new Map();
  const filme = filmHtml(plano, (item) => {
    const n = `assets/${item.nome_arquivo}`;
    nomes.set(item.arquivo, n);
    return n;
  });
  assert.match(filme.html, /viewport" content="width=1080, height=1920"/);
  assert.ok(filme.html.indexOf("captions.vtt") < filme.html.indexOf("cravo.jpg"));
  assert.ok(filme.html.indexOf("cravo.jpg") < filme.html.indexOf("lipsync-9.mp4"));
  assert.match(filme.html, /<img id="broll-/);
  assert.match(filme.html, /object-fit: contain/);
  assert.match(filme.html, /volume="0.600"/);
  assert.match(filme.html, /\[0,0.2\]/);
  assert.match(filme.vtt, /Olha/);
  assert.equal(filme.camadas, 4);
  assert.ok(filme.avisos.some((a) => a.includes("fade")));
});
