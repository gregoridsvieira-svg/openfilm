/**
 * The editor account is the panel account. Approving the code on the panel signs this computer in as that person.
 * If the team panel is not on this Studio, the previous account block stays.
 */
import React from 'react';
import { User } from 'lucide-react';
import { useT } from '@/i18n';
import { pluginApi } from '@/lib/plugin-api';
import { AccountGroup } from './AccountGroup';
import { SettingsButton, SettingsGroup, SettingsItem, settingsError } from './ui';

interface Estado {
  conectado: boolean;
  painel: string;
  usuario: string | null;
  equipe: string | null;
  email?: string | null;
}
interface Modelo { id: string; nome?: string; provedor?: string }
interface Modelos {
  chat: string | null;
  texto: Modelo[];
  imagem: { id: string; nome: string };
  video: { id: string; nome: string };
}

const api = pluginApi('mastercopy');

/** Copy, the panel page of this window. The editor's login is that page's login. */
export function irAoPainel() {
  const n = (window as unknown as { openfilmNative?: { superficie?: { painel?: () => Promise<unknown> } } }).openfilmNative;
  void n?.superficie?.painel?.();
}

/** Who is signed in on the panel, as the account button shows them. */
export function usePainelSessao() {
  const [estado, setEstado] = React.useState<Estado | null>(null);
  const ler = React.useCallback(async () => {
    try { setEstado(await api.get<Estado>('estado')); } catch { setEstado(null); }
  }, []);
  React.useEffect(() => {
    void ler();
    const id = window.setInterval(() => { void ler(); }, 15000);
    return () => window.clearInterval(id);
  }, [ler]);
  const sair = React.useCallback(async () => {
    try { setEstado(await api.post<Estado>('sair')); } catch { setEstado((was) => (was ? { ...was, conectado: false, usuario: null } : was)); }
    irAoPainel();
  }, []);
  return { estado, sair };
}

export function PainelConta() {
  const t = useT();
  const [estado, setEstado] = React.useState<Estado | null>(null);
  const [ausente, setAusente] = React.useState(false);
  const [modelos, setModelos] = React.useState<Modelos | null>(null);
  const [codigo, setCodigo] = React.useState('');
  const [espera, setEspera] = React.useState(false);
  const [erro, setErro] = React.useState('');

  const ler = React.useCallback(async () => {
    try {
      const e = await api.get<Estado>('estado');
      setEstado(e);
      setAusente(false);
      if (e.conectado) {
        try { setModelos(await api.get<Modelos>('modelos')); } catch { setModelos(null); }
      } else setModelos(null);
    } catch {
      setAusente(true);
    }
  }, []);

  React.useEffect(() => { void ler(); }, [ler]);

  const entrar = async () => {
    if (!estado) return;
    setErro('');
    setEspera(true);
    try {
      const pedido = await api.post<{ codigo?: string; url?: string; intervalo?: number }>('conectar', { painel: estado.painel });
      const code = pedido.codigo ?? '';
      setCodigo(code);
      if (pedido.url) window.open(pedido.url, '_blank', 'noopener');
      const pausa = Math.max(1, pedido.intervalo ?? 2) * 1000;
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, pausa));
        const tkn = await api.post<Estado & { estado?: string }>('token', { codigo: code });
        if (tkn.conectado) {
          setCodigo('');
          setEspera(false);
          await ler();
          return;
        }
        if (tkn.estado === 'expirado' || tkn.estado === 'negado') {
          setErro(tkn.estado === 'negado' ? 'negado' : 'expirado');
          break;
        }
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
    setEspera(false);
  };

  const sair = async () => {
    setErro('');
    try {
      setEstado(await api.post<Estado>('sair'));
      setModelos(null);
      setCodigo('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  };

  if (ausente) return <AccountGroup />;
  if (!estado) {
    return (
      <SettingsGroup title={t('settings.account.group')}>
        <SettingsItem mark={<User size={18} aria-hidden />} title={t('settings.account.group')} description={t('settings.account.loading')} />
      </SettingsGroup>
    );
  }

  const nome = estado.usuario || estado.email || '';
  const linha = estado.conectado
    ? t('settings.account.panelIn').replace('{nome}', nome || estado.equipe || '')
    : codigo ? t('settings.account.panelCode').replace('{codigo}', codigo) : t('settings.account.panelOut');

  return (
    <>
      <SettingsGroup title={t('settings.account.group')}>
        <SettingsItem
          mark={<User size={18} aria-hidden />}
          title={estado.conectado ? (nome || estado.equipe || t('settings.account.group')) : t('settings.account.group')}
          description={(
            <>
              <span className="block">{linha}{estado.conectado && estado.equipe ? ` · ${estado.equipe}` : ''}</span>
              {espera ? <span className="mt-1 block" role="status">{t('settings.account.panelWait')}</span> : null}
              {erro ? <span className={`mt-1 block ${settingsError}`} role="alert">{erro}</span> : null}
            </>
          )}
          control={estado.conectado
            ? <SettingsButton variant="quiet" onClick={() => void sair()}>{t('settings.account.panelLeave')}</SettingsButton>
            : <SettingsButton variant="primary" disabled={espera} onClick={() => void entrar()}>{t('settings.account.panelEnter')}</SettingsButton>}
        />
      </SettingsGroup>
      {modelos ? (
        <SettingsGroup title={t('settings.account.panelModels')}>
          <SettingsItem
            title={t('settings.account.panelModels')}
            description={(
              <span className="block">
                {t('settings.account.panelChat').replace('{modelo}', modelos.chat || '—')}
                {' · '}
                {t('settings.account.panelImage').replace('{modelo}', modelos.imagem?.nome || modelos.imagem?.id || '—')}
                {' · '}
                {t('settings.account.panelVideo').replace('{modelo}', modelos.video?.nome || modelos.video?.id || '—')}
                {modelos.texto?.length
                  ? <span className="mt-1 block">{t('settings.account.panelTexts').replace('{lista}', modelos.texto.map((m) => m.id).join(', '))}</span>
                  : <span className="mt-1 block">{t('settings.account.panelNone')}</span>}
              </span>
            )}
          />
        </SettingsGroup>
      ) : null}
    </>
  );
}
