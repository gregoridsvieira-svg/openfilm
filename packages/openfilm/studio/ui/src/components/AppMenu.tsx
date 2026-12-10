/**
 * The app menu: Settings, and the panel account. Signed out, the button opens the panel's login.
 * The editor is not a way into a community, a website or another account.
 */
import React from 'react';
import { LogIn, LogOut, Settings2, UserRound } from 'lucide-react';
import { useT } from '@/i18n';
import { useClickOpen } from '@/lib/click-open';
import { menuStep } from '@/lib/menu-position';
import { irAoPainel, usePainelSessao } from './settings/PainelConta';
import { BrandLogo } from './BrandLogo';
import { Popover } from './Popover';
import { Toast, useToast } from './Toast';
import type { SettingsSection } from './settings/SettingsModal';
import styles from './AppMenu.module.css';

/**
 * Who the person is, on the account menu's button: signed in with a Community page, that page's picture and name (its
 * @name is the menu's head's), drawn at once from what was kept and read again under it; else the OpenFilm account's;
 * signed out, this computer's.
 */
function AccountMark({ sidebar, nome }: { sidebar: boolean; nome: string }) {
  const avatar = <UserRound size={sidebar ? 16 : 14} aria-hidden />;
  if (!sidebar) return avatar;
  return <>
    <span className={styles.sidebarAvatar}>{avatar}</span>
    <span className={styles.sidebarName}>{nome}</span>
  </>;
}

export function AppMenu({ onSettings, account = false, sidebar = false }: { onSettings: (section: SettingsSection) => void; account?: boolean; sidebar?: boolean }) {
  const t = useT();
  const popup = useClickOpen();
  const toast = useToast();
  const painel = usePainelSessao();
  const conectado = Boolean(painel.estado?.conectado);
  const nome = conectado
    ? (painel.estado?.usuario || painel.estado?.email || painel.estado?.equipe || t('settings.account.group'))
    : t('settings.account.panelEnter');
  const trigger = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const focused = React.useRef(false);
  const id = React.useId();

  const items = () => Array.from(panel.current?.querySelectorAll<HTMLElement>(':is([role="menuitem"], [role="menuitemradio"]):not([aria-disabled="true"])') ?? []);
  const focusItem = (row: HTMLElement | undefined) => { row?.focus({ preventScroll: true }); row?.scrollIntoView({ block: 'nearest' }); };
  const focus = (last = false) => requestAnimationFrame(() => {
    const rows = items();
    focusItem(rows[last ? rows.length - 1 : 0]);
  });
  const dismiss = (restore = false) => {
    popup.dismiss();
    if (restore) trigger.current?.focus({ preventScroll: true });
    focused.current = false;
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Tab') { dismiss(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const rows = items();
    const current = rows.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1
      : menuStep(current, event.key === 'ArrowUp' ? -1 : 1, rows.length);
    focusItem(rows[next]);
  };
  const onBlur = (event: React.FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (next && !panel.current?.contains(next) && next !== trigger.current) dismiss();
  };
  const showsAccount = sidebar || account;
  const menuLabel = t(showsAccount ? 'settings.account.group' : 'project.appMenu');
  const row = (key: string, icon: React.ReactNode, label: string, run: () => void) => (
    <button key={key} type="button" role="menuitem" tabIndex={-1} className={styles.row} data-account-row={key} onClick={() => { dismiss(true); run(); }}>
      <span className="of-menu-icon" aria-hidden>{icon}</span><span className={styles.label}>{label}</span>
    </button>
  );
  return <><Popover block={sidebar} placement={sidebar ? 'top' : account ? 'bottom' : 'auto'} clampToViewport={showsAccount} open={popup.open} onOpenChange={(next) => { if (next) popup.setOpen(true); else dismiss(focused.current); }} layer={10060}
    onEscapeKeyDown={(event) => { event.stopPropagation(); dismiss(focused.current); }}
    trigger={<button ref={trigger} data-account-trigger={showsAccount || undefined} data-sidebar-account={sidebar || undefined} type="button" aria-label={menuLabel} title={showsAccount ? menuLabel : undefined} aria-haspopup="menu" aria-expanded={popup.open} aria-controls={popup.open ? id : undefined}
      onClick={(event) => { event.stopPropagation(); popup.toggle(); if (!popup.open) { if (event.detail === 0) focus(); else requestAnimationFrame(() => panel.current?.focus({ preventScroll: true })); } }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault(); event.stopPropagation(); popup.setOpen(true); focus(event.key === 'ArrowUp');
      }}
      className={sidebar ? styles.sidebarAccount : account ? styles.accountTrigger : `flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] outline-none transition hover:bg-[var(--bg-hover)] hover:text-[var(--text)] focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${popup.open ? 'bg-[var(--bg-hover)] text-[var(--text)]' : ''}`}>
      {showsAccount ? <AccountMark sidebar={sidebar} nome={nome} /> : <BrandLogo size={15} />}
    </button>}>
    <div ref={panel} id={id} data-app-menu role="menu" tabIndex={-1} aria-label={menuLabel}
      onKeyDown={onKeyDown} onFocusCapture={() => { focused.current = true; }} onBlur={onBlur} className={`${styles.menu} ${showsAccount ? styles.accountMenu : ''}`}>
      {showsAccount && popup.open ? <AccountHead conectado={conectado} nome={nome} equipe={painel.estado?.equipe} onEnter={() => { dismiss(true); irAoPainel(); }} /> : null}
      <button type="button" role="menuitem" tabIndex={-1} className={styles.row} onClick={() => { dismiss(true); onSettings('general'); }}>
        <span className="of-menu-icon"><Settings2 aria-hidden /></span><span className={styles.label}>{t('settings.title')}</span>
      </button>
      {showsAccount && conectado ? <AccountFoot row={row} onLeave={() => { void painel.sair(); }} /> : null}
    </div>
  </Popover><Toast toast={toast.current} /></>;
}

type Row = (key: string, icon: React.ReactNode, label: string, run: () => void, end?: React.ReactNode) => React.ReactNode;

/** The panel account. Signed out, the button opens the panel's login. The editor stays behind that login. */
function AccountHead({ conectado, nome, equipe, onEnter }: {
  conectado: boolean;
  nome: string;
  equipe?: string | null;
  onEnter: () => void;
}) {
  if (!conectado) {
    return (
      <>
        <div className={styles.panel} data-account-head="signed-out">
          <button type="button" role="menuitem" tabIndex={-1} className={`${styles.panelButton} ${styles.panelButtonMain}`} onClick={onEnter}>
            <LogIn size={14} aria-hidden />{nome}
          </button>
        </div>
        <div className="of-menu-sep" role="separator" />
      </>
    );
  }
  return (
    <>
      <div className={styles.panel} data-account-head="panel">
        <div className={`${styles.switch} ${styles.switchStill}`} data-account-head="one">
          <UserRound size={16} aria-hidden />
          <span className={styles.whoWords}><b>{nome}</b>{equipe ? <small>{equipe}</small> : null}</span>
        </div>
      </div>
      <div className="of-menu-sep" role="separator" />
    </>
  );
}

/** Signing out of the panel account returns to the panel, where the login lives. */
function AccountFoot({ row, onLeave }: { row: Row; onLeave: () => void }) {
  const t = useT();
  return (
    <>
      <div className="of-menu-sep" role="separator" />
      {row('sign-out', <LogOut />, t('settings.account.panelLeave'), onLeave)}
    </>
  );
}

