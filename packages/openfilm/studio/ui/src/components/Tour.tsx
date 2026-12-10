/** A short first-run tour: where the edit, the team panel and the useful keys are. Once, until it is dismissed.
 * Drawn on the document, above the title bar, the chat and the timeline. Inside the page those layers cover it. */
import React from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@/i18n';

const KEY = 'mastercopy.tour';
const STEPS = ['where', 'chat', 'keys'] as const;

export function Tour() {
  const t = useT();
  const [step, setStep] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    try { setOpen(localStorage.getItem(KEY) !== '1'); } catch { setOpen(false); }
  }, []);
  if (!open) return null;
  const id = STEPS[step];
  const close = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* this visit only */ }
    setOpen(false);
  };
  const layer = (
    <div role="dialog" aria-modal="true" aria-labelledby="mc-tour-title" data-mc-tour=""
      className="flex items-center justify-center p-6"
      style={{ position: 'fixed', inset: 0, zIndex: 10040, WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
      <button type="button" className="absolute inset-0 bg-black/60" aria-label={t('tour.skip')} onClick={close} />
      <div className="relative max-h-[min(560px,calc(100vh-48px))] w-full max-w-[440px] overflow-auto rounded-[16px] border border-[var(--border)] bg-[var(--bg-panel)] p-5 text-[var(--text)] shadow-[0_24px_64px_rgba(0,0,0,.45)]">
        <p className="text-[12px] text-[var(--text-faint)]">{t('tour.step').replace('{n}', String(step + 1)).replace('{total}', String(STEPS.length))}</p>
        <h2 id="mc-tour-title" className="mt-1 text-[18px] font-semibold">{t(`tour.${id}Title`)}</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-muted)]">{t(`tour.${id}`)}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" className="text-[13px] text-[var(--text-muted)] underline underline-offset-2" onClick={close}>{t('tour.skip')}</button>
          <span className="flex gap-2">
            {step > 0 ? <button type="button" className="rounded-full px-3 py-1.5 text-[13px] hover:bg-[var(--bg-hover)]" onClick={() => setStep((n) => n - 1)}>{t('tour.back')}</button> : null}
            <button type="button" className="rounded-full bg-[var(--primary)] px-3 py-1.5 text-[13px] text-[var(--on-primary)]" onClick={() => (step === STEPS.length - 1 ? close() : setStep((n) => n + 1))}>
              {step === STEPS.length - 1 ? t('tour.done') : t('tour.next')}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
  return createPortal(layer, document.body);
}
