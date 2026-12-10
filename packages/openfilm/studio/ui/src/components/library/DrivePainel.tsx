/**
 * The Google Drive already linked on the panel account. The sign-in stays on the panel.
 * Files stay on Drive until one is used in a film.
 */
import React from 'react';
import { pluginApi } from '@/lib/plugin-api';

type Pasta = { id: number; nome: string; tipo: string; estado?: string; itens?: number | null; nicho?: string | null; conta?: string | null };
type Drive = { conectado?: boolean; pastas?: Pasta[]; vincular?: string };

const AREA: Record<string, string> = { avatar: 'Avatares', broll: 'B-rolls', sfx: 'Sons e trilhas', voz: 'Vozes', outro: 'Outras' };

export function DrivePainel({ projectId }: { projectId?: string | null }) {
  const api = React.useMemo(() => pluginApi('mastercopy'), []);
  const [dados, setDados] = React.useState<Drive | null>(null);
  const [erro, setErro] = React.useState('');

  const ler = React.useCallback(() => {
    setErro('');
    api.get<Drive>(projectId ? `projects/${encodeURIComponent(projectId)}/drive` : 'drive')
      .then(setDados)
      .catch((e) => setErro(e instanceof Error ? e.message : 'Não foi possível ler o Drive.'));
  }, [api, projectId]);

  React.useEffect(() => { ler(); }, [ler]);

  const vincular = () => {
    const n = (window as unknown as { openfilmNative?: { superficie?: { painel?: (caminho?: string) => Promise<unknown> } } }).openfilmNative;
    void n?.superficie?.painel?.(dados?.vincular || '/profile');
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-3">
      <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">O Google Drive da conta. A conexão é a do painel. O arquivo continua no Drive e só entra no filme quando é usado.</p>
      {erro ? <p className="mt-3 text-[12px] text-[var(--text)]">{erro}</p> : null}
      {dados == null && !erro ? <p className="mt-4 text-[12px] text-[var(--text-muted)]">Lendo o Drive…</p> : null}
      {dados && !dados.conectado ? (
        <button type="button" onClick={vincular} className="mt-3 rounded-full bg-[var(--primary)] px-3 py-1.5 text-[12px] text-[var(--on-primary)]">Vincular Google Drive</button>
      ) : null}
      {dados?.conectado ? (
        <>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={vincular} className="rounded-full px-3 py-1.5 text-[12px] text-[var(--text)] ring-1 ring-inset ring-[var(--border)]">Pastas no painel</button>
            <button type="button" onClick={ler} className="rounded-full px-3 py-1.5 text-[12px] text-[var(--text-muted)] ring-1 ring-inset ring-[var(--border)]">Atualizar</button>
          </div>
          {(dados.pastas ?? []).length === 0 ? <p className="mt-4 text-[12px] text-[var(--text-muted)]">Nenhuma pasta vinculada. Escolha as pastas de avatar, b-roll, som e voz no painel.</p> : (
            <ul className="mt-3 flex flex-col gap-2">
              {(dados.pastas ?? []).map((p) => (
                <li key={p.id} className="rounded-[10px] border border-[var(--border)] bg-[var(--bg-field)] px-3 py-2">
                  <strong className="block text-[13px] text-[var(--text)]">{p.nome}</strong>
                  <span className="text-[12px] text-[var(--text-muted)]">{[AREA[p.tipo] ?? p.tipo, p.nicho, p.itens != null ? `${p.itens} arquivos` : null, p.estado === 'pronta' ? null : p.estado].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}
