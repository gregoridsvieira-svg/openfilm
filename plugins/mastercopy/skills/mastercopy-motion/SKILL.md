---
name: mastercopy-motion
description: Motion do time no editor: modelos em GSAP (título, número, lista, destaque, tarja, prova), composições do HyperFrames que tocam ao vivo na timeline, e composições do Remotion renderizadas como clipe. Leia inteira antes de criar qualquer animação, gráfico ou texto animado numa peça. Depende da skill film.
---

# Motion do time

Cada animação é uma **página** do filme (skill film: a página desenha pelo tempo `t`, nada anda sozinho). Os modelos do time já seguem isso: uma timeline do GSAP pausada que o editor posiciona em `t` a cada quadro. Por isso a animação toca ao vivo na timeline, a pessoa pode mover, aparar e trocar, e o render sai igual.

## Os modelos

`mastercopy kit` põe no projeto `mc/gsap.min.js` e `mc/modelos/`:

| modelo | para quê | tamanho |
|---|---|---|
| `titulo.html` | frase-chave do gancho ou da virada, palavra a palavra, com tarja no destaque | 1000×520 |
| `numero.html` | número, preço, porcentagem, tempo contando até o valor dito | 960×460 |
| `lista.html` | passos, sinais, benefícios, erros (✓ verde ou ✕ vermelho), um item por vez | 980×900 |
| `destaque.html` | círculo, seta, sublinhado, x ou check desenhado sobre uma área do quadro | o quadro todo |
| `lower.html` | tarja de nome e cargo de quem fala | 900×260 |
| `prova.html` | print, depoimento, resultado real num card com selo | 960×1200 |

## Como usar

1. Copie o modelo para `motion/<nome-do-momento>.html` (ex.: `motion/numero-ganho.html`). Nunca edite `mc/modelos/`: ele se atualiza.
2. Mude **só o bloco `P`** no topo: os textos e números **ditos na fala**, as cores do estilo (da referência ou do briefing), os tempos. `duracao` é o clipe todo; a saída acontece no fim. Na lista, `primeiro` e `intervalo` põem cada item no instante em que a fala diz o item (tempos do `.vtt`, menos o `at` do clipe).
3. Ponha no film.html na faixa de textos (a de cima): `<iframe id="numero-ganho" src="motion/numero-ganho.html" at="4.2" style="left: 60px; top: 1100px"></iframe>`. A página já diz a largura e a altura; o clipe só põe `left` e `top`. O `destaque` cobre o quadro inteiro: sem estilo de posição; meça `x, y, w, h` olhando o quadro com `look` naquele instante.
4. Grave e confira com `look` no instante e na saída (ex.: `look 4.3 5.8`).

## Regras de dose (o conteúdo decide)

- Animação só onde a fala pede: número, lista, passo a passo, comparação, prova, nome de quem fala, frase-chave. Fala que se sustenta sozinha fica limpa.
- Uma coisa protagonista por vez: animação não divide o instante com b-roll cheio nem com outro texto. Com rosto na tela, a animação fica fora do rosto (metade de baixo ou de cima) e longe da legenda.
- No gancho, no máximo uma animação, e ela entra junto da palavra (até 0,1 s antes).
- Números em algarismo; preço com "R$"; nada de prometer cura, nada de antes e depois de corpo, nada de nome de pessoa real sem autorização.
- Entrada 0,25–0,45 s, saída 0,2–0,3 s, segurar o resto. Curvas: entrada `power3.out` ou `back.out`, saída `power2.in`.

## HyperFrames (cenas mais elaboradas)

Para um gancho com várias cenas, transições de motion, troca de cor, morph, câmera que não para: uma composição do HyperFrames, no formato dele (raiz com `data-composition-id`, `data-width`, `data-height`, `data-duration`; cada cena com `data-start`, `data-duration`, `data-track-index`; a timeline GSAP **pausada** em `window.__timelines[<id>]`).

1. `mastercopy hyperframes novo <nome>` cria `motion/<nome>/index.html` do modelo do time, com `gsap.min.js` e `hf-ponte.js` ao lado. A ponte é o **último script** e faz a composição tocar ao vivo na timeline; nunca a tire.
2. Escreva as cenas e a timeline. As armadilhas do HyperFrames valem: `fromTo` com partida explícita, `immediateRender: false` no que começa visível, nada de `"+="`, CSS dentro do `index.html`, só transform/opacidade/filtro/cor animados.
3. No filme: `<iframe id="<nome>" src="motion/<nome>/index.html" at="…"></iframe>` (tamanho e duração vêm da raiz).
4. `mastercopy hyperframes conferir <nome>` roda o check do HyperFrames (texto pequeno, frase sem tempo de leitura, sobreposição). Corrija o que ele acusar.
5. `mastercopy hyperframes render <nome>` só quando a página ao vivo não basta (desfoque de movimento, peça pesada): sai `assets/motion-<nome>.webm` com transparência, que entra como `<video>` no lugar do iframe.

## Remotion (componentes React)

Para um componente em React ou um efeito que a página não faz bem: `mastercopy remotion novo` põe o projeto do time em `remotion/` (a primeira vez instala os pacotes, leva minutos). As composições ficam em `remotion/src/` e se registram em `src/Raiz.tsx`, com fundo transparente, 1080×1920, 30 fps; os textos entram por `props`. `mastercopy remotion` com `{"acao":"render","composicao":"Cartela","nome":"metodo","props":{…}}` gera `assets/remotion-<nome>.webm` com transparência, que entra como `<video src="…" at="…">` na faixa de textos. Não toca ao vivo: cada mudança é um render novo. Prefira os modelos e o HyperFrames; use o Remotion quando a pessoa pedir ou quando só ele resolve.

## Fazer um novo

Quando nenhum modelo serve (gráfico de barras, linha do tempo, comparação lado a lado, mapa), escreva uma página nova em `motion/` no mesmo molde: carregue `../mc/gsap.min.js`, monte o DOM a partir de um bloco `P`, crie `gsap.timeline({ paused: true })` e termine com `window.film = { duration, width, height, frame(t) { tl.seek(t, false) } }`. Nada de `setInterval`, `requestAnimationFrame`, `Date.now()`, `Math.random()` sem semente, nem vídeo tocando sozinho: o mesmo `t` tem que dar o mesmo quadro (o `look` confere). Imagem: `ready` com a promessa de carregar. Se o modelo novo servir para outras peças, diga à pessoa.
