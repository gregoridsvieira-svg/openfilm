import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export const cartelaPadrao = { titulo: 'MÉTODO DE 8 SEGUNDOS', subtitulo: 'sem academia, sem remédio', cor: '#ffd400', topo: 1180 };
type Props = typeof cartelaPadrao;

/** Cartela com mola: entra subindo, o destaque varre, sai no fim. Os textos são os da fala. */
export const Cartela: React.FC<Props> = ({ titulo, subtitulo, cor, topo }) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const entra = spring({ frame: f, fps, config: { damping: 14, stiffness: 160 } });
  const varre = spring({ frame: f - 6, fps, config: { damping: 20 } });
  const sai = interpolate(f, [durationInFrames - 8, durationInFrames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ backgroundColor: 'transparent', fontFamily: 'Montserrat, "Arial Black", Arial, sans-serif' }}>
      <div style={{ position: 'absolute', left: 60, right: 60, top: topo, opacity: sai, transform: `translateY(${(1 - entra) * 160}px) scale(${0.85 + 0.15 * entra})` }}>
        <div style={{ position: 'relative', display: 'inline-block', padding: '10px 26px' }}>
          <div style={{ position: 'absolute', inset: 0, background: cor, borderRadius: 18, transform: `scaleX(${varre})`, transformOrigin: 'left center' }} />
          <span style={{ position: 'relative', fontSize: 88, fontWeight: 900, color: '#111', lineHeight: 1.05 }}>{titulo}</span>
        </div>
        <div style={{ marginTop: 18, fontSize: 52, fontWeight: 800, color: '#fff', WebkitTextStroke: '3px #000', paintOrder: 'stroke fill', opacity: interpolate(f, [10, 18], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>{subtitulo}</div>
      </div>
    </AbsoluteFill>
  );
};
