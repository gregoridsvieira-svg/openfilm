/**
 * Mídias já fichadas da conta logada no painel, dentro da Library.
 * A ficha vem pronta. Usar baixa o arquivo para o filme. Gerar pede ao painel, com a chave do admin.
 */
import React from 'react';
import { pluginApi } from '@/lib/plugin-api';

type Tomada = { de?: number; ate?: number; descricao?: string };

type Ficha = {
  resumo?: string | null;
  papeis?: string[];
  pessoas?: string | null;
  ambiente?: string | null;
  acao?: string | null;
  emocao?: string | null;
  estilo?: string | null;
  uso?: string | null;
  texto_na_tela?: string | null;
  objetos?: string[];
  palavras?: string[];
  tomadas?: Tomada[];
  qualidade?: number | null;
  categoria?: string | null;
  subtipo?: string | null;
  clima?: string | null;
  leitura?: { sugere?: string; duplo_sentido?: boolean; associacoes?: string[] } | null;
};

type Midia = {
  id: number;
  nome: string;
  tipo: string;
  resumo?: string | null;
  papeis?: string[];
  pasta?: string | null;
  duracao?: number | null;
  orientacao?: string | null;
  largura?: number | null;
  altura?: number | null;
  miniatura?: string | null;
  ficha?: Ficha | null;
  arquivo: string;
  nome_arquivo: string;
  hash?: string | null;
};

const seg = (s: number) => (s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);

function capaDe(projectId: string, id: number): string {
  return `/api/plugins/mastercopy/projects/${encodeURIComponent(projectId)}/miniatura/${id}`;
}

type Lista = { itens?: Midia[] };

export function PainelAcervo({ projectId }: { projectId: string }) {
  const api = React.useMemo(() => pluginApi('mastercopy'), []);
  const [itens, setItens] = React.useState<Midia[] | null>(null);
  const [aviso, setAviso] = React.useState('');
  const [busca, setBusca] = React.useState('');
  const [tipo, setTipo] = React.useState<'imagem' | 'video'>('video');
  const [prompt, setPrompt] = React.useState('');
  const [gerando, setGerando] = React.useState(false);
  const [usando, setUsando] = React.useState<number | null>(null);
  const [aberta, setAberta] = React.useState<Midia | null>(null);

  const carregar = React.useCallback(async (q: string) => {
    setAviso('');
    try {
      const r = await api.get<Lista>(`projects/${encodeURIComponent(projectId)}/midias?q=${encodeURIComponent(q)}`);
      setItens(r.itens ?? []);
    } catch (e) {
      setItens([]);
      setAviso(e instanceof Error ? e.message : 'Não foi possível ler o acervo do painel.');
    }
  }, [api, projectId]);

  React.useEffect(() => { void carregar(''); }, [carregar]);

  React.useEffect(() => {
    if (!aberta) return undefined;
    const fechar = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberta(null); };
    window.addEventListener('keydown', fechar);
    return () => window.removeEventListener('keydown', fechar);
  }, [aberta]);

  const usar = async (m: Midia) => {
    setUsando(m.id);
    setAviso('');
    try {
      const r = await api.post<{ nome: string; novo?: boolean }>(`projects/${encodeURIComponent(projectId)}/trazer`, { arquivo: m.arquivo, nome: m.nome_arquivo, hash: m.hash ?? null });
      setAviso(r.novo ? `Há uma versão nova no painel. “${r.nome}” neste PC continua o arquivo já baixado.` : `“${r.nome}” entrou neste filme, com a ficha que já tinha no painel.`);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Não foi possível trazer esta mídia.');
    } finally {
      setUsando(null);
    }
  };

  const gerar = async () => {
    const texto = prompt.trim();
    if (!texto || gerando) return;
    setGerando(true);
    setAviso('');
    try {
      const pedido = await api.post<{ id: number; nome?: string }>(`projects/${encodeURIComponent(projectId)}/geracoes`, { tipo, prompt: texto, proporcao: '9:16', segundos: tipo === 'video' ? 5 : undefined });
      const nome = pedido.nome ? ` com ${pedido.nome}` : '';
      for (let i = 0; i < 40; i += 1) {
        await new Promise((r) => window.setTimeout(r, 3000));
        const g = await api.get<{ estado: string; arquivo?: string | null; nome_arquivo?: string | null; hash?: string | null; erro?: string | null }>(`projects/${encodeURIComponent(projectId)}/geracoes/${pedido.id}`);
        if (g.estado === 'pronta' && g.arquivo && g.nome_arquivo) {
          await api.post(`projects/${encodeURIComponent(projectId)}/trazer`, { arquivo: g.arquivo, nome: g.nome_arquivo, hash: g.hash ?? null });
          setPrompt('');
          setAviso(`A mídia nova${nome} entrou neste filme. A chave usada é a do painel.`);
          return;
        }
        if (g.estado === 'erro') {
          setAviso(g.erro || 'A geração falhou.');
          return;
        }
      }
      setAviso('A geração continua no painel. Abra de novo daqui a pouco.');
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'O painel não gerou esta mídia.');
    } finally {
      setGerando(false);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-3">
      <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">Acervo da conta logada. A ficha já vem do painel. A chave de geração fica lá: o admin troca uma vez e vale para todo mundo.</p>
      <form className="mt-3 flex flex-col gap-2 rounded-[10px] border border-[var(--border)] p-3" onSubmit={(e) => { e.preventDefault(); void gerar(); }}>
        <div className="flex gap-1">
          {(['video', 'imagem'] as const).map((id) => (
            <button key={id} type="button" aria-pressed={tipo === id} onClick={() => setTipo(id)}
              className={`rounded-full px-3 py-1 text-[12px] ${tipo === id ? 'bg-[var(--text)] text-[var(--dialog-main)]' : 'text-[var(--text-muted)] ring-1 ring-inset ring-[var(--border)]'}`}>
              {id === 'video' ? 'Vídeo' : 'Imagem'}
            </button>
          ))}
        </div>
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} placeholder="Descreva a mídia nova. O painel gera com a chave do admin."
          className="w-full resize-none rounded-[8px] bg-[var(--bg-field)] px-2.5 py-2 text-[13px] text-[var(--text)] outline-none" />
        <button type="submit" disabled={gerando || !prompt.trim()} className="self-start rounded-full bg-[var(--primary)] px-3 py-1.5 text-[12px] text-[var(--on-primary)] disabled:opacity-45">
          {gerando ? 'Gerando no painel…' : 'Gerar nova'}
        </button>
      </form>
      <form className="mt-3" onSubmit={(e) => { e.preventDefault(); void carregar(busca); }}>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar no acervo"
          className="h-8 w-full rounded-[8px] bg-[var(--bg-field)] px-2.5 text-[13px] text-[var(--text)] outline-none" />
      </form>
      {aviso ? <p role="status" className="mt-3 text-[12px] leading-relaxed text-[var(--text)]">{aviso}</p> : null}
      {itens === null ? <p className="mt-4 text-[12px] text-[var(--text-muted)]">Lendo o acervo…</p> : itens.length === 0 ? (
        <p className="mt-4 text-[12px] text-[var(--text-muted)]">Nenhuma mídia fichada nesta conta, ou o editor ainda não está ligado ao painel.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-2">
          {itens.map((m) => (
            <li key={m.id} className="overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--bg-field)]">
              <button type="button" onClick={() => setAberta(m)} className="block w-full text-left" title={m.nome}>
                <Capa projectId={projectId} midia={m} />
                <span className="block px-2 pb-1 pt-1.5">
                  <span className="block overflow-hidden text-[12px] font-medium leading-snug text-[var(--text)]" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{m.ficha?.resumo || m.resumo || m.nome}</span>
                  <span className="mt-0.5 block truncate text-[10px] text-[var(--text-faint)]">{[m.tipo, m.duracao ? `${m.duracao}s` : null, m.pasta].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
              <div className="px-2 pb-2">
                <button type="button" disabled={usando === m.id} onClick={() => { void usar(m); }}
                  className="rounded-full bg-[var(--primary)] px-2.5 py-1 text-[11px] text-[var(--on-primary)] disabled:opacity-45">
                  {usando === m.id ? 'Trazendo…' : 'Usar'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {aberta ? <FichaAberta midia={aberta} projectId={projectId} usando={usando === aberta.id} onUsar={() => { void usar(aberta); }} onFechar={() => setAberta(null)} /> : null}
    </div>
  );
}

function Capa({ projectId, midia }: { projectId: string; midia: Midia }) {
  const [falhou, setFalhou] = React.useState(false);
  const tem = Boolean(midia.miniatura) && !falhou;
  return (
    <span className="relative block aspect-[4/3] bg-[color-mix(in_srgb,var(--primary)_18%,var(--bg))]">
      {tem ? <img src={capaDe(projectId, midia.id)} alt="" draggable={false} onError={() => setFalhou(true)} className="h-full w-full object-cover" /> : (
        <span className="flex h-full items-center justify-center text-[11px] uppercase tracking-wide text-[var(--text-faint)]">{midia.tipo}</span>
      )}
      {midia.duracao ? <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 py-0.5 text-[10px] text-white">{midia.duracao}s</span> : null}
    </span>
  );
}

function FichaAberta({ midia, projectId, usando, onUsar, onFechar }: {
  midia: Midia; projectId: string; usando: boolean; onUsar: () => void; onFechar: () => void;
}) {
  const f = midia.ficha ?? null;
  const linhas: [string, string][] = [
    ['Pessoas', f?.pessoas ?? ''],
    ['Ambiente', f?.ambiente ?? ''],
    ['Ação', f?.acao ?? ''],
    ['Emoção', f?.emocao ?? ''],
    ['Estilo', (f?.estilo ?? '').replaceAll('_', ' ')],
    ['Categoria', [f?.categoria, f?.subtipo].filter(Boolean).join(' · ')],
    ['Clima', f?.clima ?? ''],
    ['Texto na tela', f?.texto_na_tela ?? ''],
    ['Quando usar', f?.uso ?? ''],
  ].filter((par): par is [string, string] => par[1].trim() !== '');
  const papeis = (f?.papeis?.length ? f.papeis : midia.papeis) ?? [];
  const meta = [midia.nome, midia.pasta, midia.orientacao, midia.largura && midia.altura ? `${midia.largura}×${midia.altura}` : null, midia.duracao != null ? `${midia.duracao}s` : null].filter(Boolean).join(' · ');

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-6">
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/55" onClick={onFechar} />
      <div role="dialog" aria-modal="true" aria-label={midia.nome} className="relative flex max-h-[min(640px,86vh)] w-[min(440px,92vw)] flex-col overflow-hidden rounded-[14px] border border-[var(--border)] bg-[var(--dialog-main)] shadow-2xl">
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
          <strong className="min-w-0 flex-1 truncate text-[13px] text-[var(--text)]">{midia.nome}</strong>
          <button type="button" onClick={onFechar} className="rounded-full px-2 py-1 text-[12px] text-[var(--text-muted)]">Fechar</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <Capa projectId={projectId} midia={midia} />
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-faint)]">{meta}</p>
          {f?.resumo || midia.resumo ? <p className="mt-2 text-[13px] leading-relaxed text-[var(--text)]">{f?.resumo || midia.resumo}</p> : (
            <p className="mt-2 text-[12px] text-[var(--text-muted)]">Esta mídia ainda não tem ficha no painel.</p>
          )}
          {papeis.length > 0 ? <p className="mt-2 text-[11px] text-[var(--text-muted)]">{papeis.map((p) => p.replaceAll('_', ' ')).join(' · ')}{f?.qualidade ? ` · qualidade ${f.qualidade}/5` : ''}</p> : null}
          {linhas.length > 0 ? (
            <dl className="mt-3 flex flex-col gap-1.5">
              {linhas.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">{k}</dt>
                  <dd className="text-[12px] leading-relaxed text-[var(--text)]">{v}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {f?.leitura?.sugere ? <p className="mt-3 text-[12px] leading-relaxed text-[var(--text-muted)]">O que sugere: {f.leitura.sugere}</p> : null}
          {f?.tomadas && f.tomadas.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-1">
              {f.tomadas.map((t, i) => (
                <li key={i} className="text-[12px] leading-relaxed text-[var(--text)]">
                  <span className="text-[var(--text-faint)]">{seg(Number(t.de) || 0)}–{seg(Number(t.ate) || 0)} </span>{t.descricao}
                </li>
              ))}
            </ul>
          ) : null}
          {f?.palavras && f.palavras.length > 0 ? <p className="mt-3 text-[11px] text-[var(--text-faint)]">{f.palavras.join(' · ')}</p> : null}
        </div>
        <div className="border-t border-[var(--border)] px-3 py-2">
          <button type="button" disabled={usando} onClick={onUsar} className="rounded-full bg-[var(--primary)] px-3 py-1.5 text-[12px] text-[var(--on-primary)] disabled:opacity-45">
            {usando ? 'Trazendo…' : 'Usar'}
          </button>
        </div>
      </div>
    </div>
  );
}
