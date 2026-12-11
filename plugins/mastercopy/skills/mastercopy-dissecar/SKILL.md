---
name: mastercopy-dissecar
description: Dissecar um vídeo ou mídia que a pessoa mandou no chat do editor (anúncio editado, referência, b-roll, print, áudio) para imitar o jeito da edição ou para usar o material no filme. Leia inteira antes de analisar qualquer vídeo enviado e antes de dizer como um vídeo foi editado.
---

# Dissecar o que a pessoa manda

A pessoa arrasta ou cola arquivos no chat: chegam como o caminho do arquivo. Pode ser **referência** ("edita igual a esse", "quero esse ritmo", "olha como esse anúncio faz") ou **material** ("usa esse vídeo", "põe esse print na prova"). Se ela não disser, pergunte em uma linha, ou deduza pelo pedido e diga o que deduziu.

Nunca invente o que não viu: o que você não conseguiu ver ou ouvir, declare.

## 1. Medir

`mastercopy analisar` com `arquivo` (o caminho que veio no chat) e `papel` (`referencia` ou `material`). Ele copia o arquivo para `referencias/` ou `assets/`, acha os cortes de cena e o ritmo, as pausas da fala, e faz as **folhas de quadros** (6 por linha, em ordem, com o índice quadro → tomada@tempo). Devolve o caminho da `partitura.json` para você preencher.

Para a fala: `get asr --src <o src que ele devolveu>`, depois `mastercopy analisar` de novo, para ligar as palavras às tomadas. Imagens e áudios só entram no projeto (áudio: `get asr` se tiver fala).

## 2. Olhar

Abra **cada folha de quadros** (são imagens: leia o arquivo para vê-las). Se uma tomada importar mais (o gancho, uma transição que você não entendeu), olhe de perto: `look referencias/<arquivo>.mp4 0.5 1.2 2.4` mostra esses instantes do vídeo. Os 3 primeiros segundos sempre de perto.

## 2b. Ouvir

Vídeo com som: o `analisar` já ouviu e escreveu a seção **Som** (efeitos com tipo, momento, corte e palavra mais perto; trilha com nível, mudanças e andamento; loudness) e a imagem `som.png` (onda e espectro, cortes em vermelho, efeitos em amarelo). Depois do `get asr`, rode `mastercopy ouvir <arquivo>`: os efeitos se ligam às palavras e a fala sai da lista. Áudio solto (uma trilha, um efeito que a pessoa mandou): `mastercopy ouvir` direto.

A leitura é por energia e timbre, sem separar a voz: confira os efeitos que vão guiar a edição. Olhe a `som.png` e, na dúvida, o trecho de perto (`look referencias/<arquivo>.mp4 4.8-5.4` mostra os quadros com a faixa do som). Corrija o tipo na partitura quando o ouvido discordar; tire o que for respiração, plosiva ou ruído.

Anote no `estilo` da partitura o padrão de som: quantos efeitos a cada 10 s, que tipo em que tipo de momento (corte, número, revelação, item de lista, CTA), quanto o som vem antes do corte, onde a trilha sobe, baixa ou para, e o nível dela em relação à fala.

## 3. Preencher a partitura

Em `.mastercopy/analises/<nome>/partitura.json`, para cada tomada:

- `tipo`: rosto · broll · tela (print, app, gráfico) · produto · texto (cartela) · depoimento · outro.
- `modo`: como a tela está composta, no vocabulário do time: `rosto` (só a pessoa), `dividida` (rosto em cima, mídia embaixo), `dividida_cima`, `janela` (mídia na tela toda, rosto pequeno), `cheio`, `zoom` (entra com soco), `deslize` (entra de lado), `flutuante` (mídia pequena sobre o rosto).
- `mostra`: o que se vê, concreto ("mão segurando o pote", "print de conversa").
- `texto_tela`: o texto fixo sobreposto (não a legenda), literal.
- `efeito`: zoom (soco ou lento), tremida, flash, desfoque, máscara, degradê, congelar, seta/círculo desenhado, contador, emoji.
- `som`: o efeito sonoro que marca a tomada (whoosh, pop, impacto, ding, riser…), se der para ouvir.
- `transicao`: como a tomada entra (corte seco, flash, chicote, zoom, deslize, fade).
- `fala`: já vem preenchida quando há `.vtt`; é o gatilho de cada entrada.

E o `estilo` do vídeo inteiro: `legenda` (palavra a palavra ou frase, cor do destaque, posição, fonte, caixa), `textos` (tamanho, cor, onde ficam), `cores`, `fonte`, `zoom` (quantos e de que tipo a cada 10 s), `ritmo` (cortes a cada 10 s, tomada média, pausas mantidas ou cortadas), `trilha` (clima, volume, onde sobe), `gancho` (o que acontece nos 3 primeiros segundos, quadro a quadro).

Grave a partitura. Diga à pessoa, em 4 a 6 linhas, o jeito do vídeo: o ritmo, o padrão de b-roll (quando entra e em que modo), os textos, os efeitos e o gancho, com o link do arquivo.

## 4. Usar

**Referência** → a edição segue o **jeito**, nunca o assunto: mesmo ritmo de corte, mesma proporção e posição de b-roll, mesmo estilo de texto e legenda, mesmos tipos de efeito nos mesmos tipos de momento (número, virada, prova, CTA), a mesma dose e o mesmo adiantamento dos efeitos sonoros e a mesma curva de trilha (skill mastercopy, passos 6 e 7). Ao editar (skill mastercopy), diga o que veio da referência. Se a referência contradiz o briefing do painel, o briefing vence; diga o conflito.

**Material** → ache o trecho útil pelas folhas e pela fala, e use só ele: `#t=in,out` no `<video>` (nunca corte o arquivo). O trecho entra no momento em que a fala diz o que ele mostra. Print, depoimento ou resultado real: o modelo de prova (skill mastercopy-motion). Áudio: na faixa de som certa.

**Ensinar ao painel**: uma referência boa pode virar padrão do nicho para toda a equipe: `mastercopy ensinar` com o arquivo e a fala. Ele envia o vídeo para fora do computador: só quando a pessoa pedir.

## Cuidados

- Vídeo de concorrente é referência de jeito: nada de copiar texto, marca, rosto ou nome de pessoa real para o filme.
- Uma referência é um exemplo; três que concordam são um padrão. Com uma só, diga que é um jeito, não a regra do nicho.
- Fala de transcrição duvidosa (números, nomes) não é fato: marque como suspeita.
