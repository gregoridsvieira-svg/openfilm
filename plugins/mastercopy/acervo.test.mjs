import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { decidir, guardar, nomeSeguro } from "./acervo.mjs";
import { garantirPastas, pastaDoTipo, PASTAS } from "./pastas.mjs";

test("cada tipo cai na pasta em que será usado", () => {
  assert.equal(pastaDoTipo("audio"), "Vozes");
  assert.equal(pastaDoTipo("avatar"), "Avatares");
  assert.equal(pastaDoTipo("lipsync"), "Avatares");
  assert.equal(pastaDoTipo("referencia"), "Referências");
  assert.equal(pastaDoTipo("drive"), "Brolls");
  assert.equal(pastaDoTipo("geracao"), "Brolls");
});

test("o nome do arquivo leva o id e não sai da pasta", () => {
  assert.equal(nomeSeguro("../fala.mp4", 4), "fala-4.mp4");
  assert.equal(nomeSeguro("", 9), "arquivo-9");
});

test("arquivo igual não baixa de novo; marca diferente só avisa", () => {
  assert.equal(decidir(null, "a", false), "baixar");
  assert.equal(decidir({ hash: "a" }, "a", true), "pronto");
  assert.equal(decidir({ hash: "a" }, "", true), "pronto");
  assert.equal(decidir({ hash: "a" }, "b", true), "novo");
  assert.equal(decidir({ hash: "a" }, "b", false), "baixar");
});

test("as quatro pastas nascem vazias uma vez na Library", async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "mc-pastas-"));
  process.env.OPENFILM_SAVED = raiz;
  try {
    assert.equal(await garantirPastas(), raiz);
    await garantirPastas();
    for (const nome of PASTAS) {
      const pasta = path.join(raiz, nome);
      assert.equal(fs.statSync(pasta).isDirectory(), true);
      assert.deepEqual(fs.readdirSync(pasta), []);
    }
  } finally {
    delete process.env.OPENFILM_SAVED;
    fs.rmSync(raiz, { recursive: true, force: true });
  }
});

test("a primeira vez grava o original; a segunda abre o mesmo arquivo", async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "mc-acervo-"));
  process.env.OPENFILM_SAVED = raiz;
  let pedidos = 0;
  const api = {
    baixar: async (_arquivo, destino) => {
      pedidos += 1;
      fs.mkdirSync(path.dirname(destino), { recursive: true });
      fs.writeFileSync(destino, "video");
      return destino;
    },
  };
  try {
    const item = { tipo: "lipsync", id: 24, nome: "lipsync-24.mp4", hash: "abc", arquivo: "/api/desktop/arquivo/lipsync/24" };
    const primeiro = await guardar(api, item);
    const segundo = await guardar(api, item);
    assert.equal(pedidos, 1);
    assert.equal(primeiro.acao, "baixado");
    assert.equal(segundo.acao, "pronto");
    assert.equal(fs.readFileSync(segundo.caminho, "utf8"), "video");
    assert.equal(segundo.caminho.includes(`${path.sep}Avatares${path.sep}`), true);
    const novo = await guardar(api, { ...item, hash: "def" });
    assert.equal(pedidos, 1);
    assert.equal(novo.acao, "novo");
    assert.equal(fs.readFileSync(novo.caminho, "utf8"), "video");
  } finally {
    delete process.env.OPENFILM_SAVED;
    fs.rmSync(raiz, { recursive: true, force: true });
  }
});
