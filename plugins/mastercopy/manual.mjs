// @ts-check
/**
 * As instruções de edição do time. A versão do painel manda: o app guarda a última que recebeu e usa esta só
 * quando nunca recebeu nenhuma (primeira vez e sem internet).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MANUAL_PADRAO = `PRINCÍPIOS DE EDIÇÃO DO TIME (valem sempre; referência, briefing e resultado medido ajustam a dose)
- O conteúdo decide: cada zoom, texto, mídia e virada nasce DESTA fala. Se serviria para qualquer vídeo, não serve.
- Uma coisa protagonista por vez: não empilhe texto, mídia e gráfico no mesmo instante.
- O gancho é o trecho mais denso e se planeja quase frase a frase: a primeira palavra forte ganha zoom ou texto; nada de respiro morto ali.
- Mostrar a coisa de verdade quando couber: a mídia que mostra explica melhor que um texto com o nome dela.
- Onde entra recurso: processo, passo a passo, comparação, antes e depois, número, lista, conceito abstrato, ferramenta citada, frase-chave. Onde não entra: fala que se sustenta sozinha.
- Primeira menção: quando a fala cita o que a mídia mostra, a mídia entra na PRIMEIRA vez que a palavra é dita.
- No gancho (primeiras ~8 palavras) só entra mídia que mostra exatamente o que é dito.
- Texto na tela: só o que é dito, no máximo 2 linhas de 3 a 4 palavras, número em algarismo, preço com "R$".
- B-roll de 2 a 4 s (mínimo 0,8 s, teto 6 s); a mídia não escreve texto (o texto é da camada de textos).
- Varie o jeito de mostrar a mídia ao longo do vídeo (dividida, janela, cheio, zoom, deslize, flutuante).
- Som não vai em todo movimento (vira tique); nenhum impacto em frase delicada (dor, perda, luto).
- Flash só com causa (revelação, número, choque); duas viradas seguidas nunca com o mesmo tipo.
- Trilha pela curva da copy: tensa, emocional, animada ou discreta; sempre abaixo da voz.
- Saúde e compliance: nada de sangue, agulha, tumor, paciente acamado, antes e depois de corpo, promessa de cura ou nome de remédio na tela.`;

function pasta() {
  const base = process.env.APPDATA || path.join(os.homedir(), '.config');
  return path.join(base, 'mastercopy-openfilm', 'dados');
}

/** A última versão das instruções que veio do painel, ou a de fábrica. */
export function instrucoesGuardadas() {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(pasta(), 'instrucoes.json'), 'utf8'));
    if (typeof d?.manual === 'string' && d.manual.trim()) return { versao: String(d.versao ?? ''), manual: d.manual, recebida: d.recebida ?? null, origem: 'painel' };
  } catch { /* nunca recebeu */ }
  return { versao: 'fabrica', manual: MANUAL_PADRAO, recebida: null, origem: 'fabrica' };
}

/** Guarda as instruções novas do painel. Igual à guardada, não grava de novo. */
export function guardarInstrucoes(/** @type {{ versao?: string, manual?: string } | null | undefined} */ i) {
  if (!i || typeof i.manual !== 'string' || !i.manual.trim()) return instrucoesGuardadas();
  const atual = instrucoesGuardadas();
  if (atual.origem === 'painel' && atual.versao === String(i.versao ?? '')) return atual;
  const destino = path.join(pasta(), 'instrucoes.json');
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const proxima = { versao: String(i.versao ?? ''), manual: i.manual, recebida: new Date().toISOString() };
  fs.writeFileSync(`${destino}.parcial`, JSON.stringify(proxima));
  fs.renameSync(`${destino}.parcial`, destino);
  return { ...proxima, origem: 'painel' };
}
