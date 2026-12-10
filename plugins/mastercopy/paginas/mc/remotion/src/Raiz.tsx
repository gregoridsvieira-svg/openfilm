import React from 'react';
import { Composition } from 'remotion';
import { Cartela, cartelaPadrao } from './Cartela';

/** Cada composição aqui renderiza um clipe para o filme. Fundo transparente: o filme põe por cima da fala. */
export const Raiz: React.FC = () => (
  <>
    <Composition id="Cartela" component={Cartela} durationInFrames={90} fps={30} width={1080} height={1920} defaultProps={cartelaPadrao} />
  </>
);
