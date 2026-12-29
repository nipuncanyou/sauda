import { useEffect, useRef, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { lessMotion, useSettings } from '../game/settings.js';
import { setGame } from '../game/store.js';
import { CloseIcon } from './icons.js';

/** A sheet of paper laid over the table. The keyboard stays on it until it is put away. */
export function Sheet({ title, children, name, onClose = () => setGame({ sheet: null }) }: { title: string; children: ReactNode; name: string; onClose?: () => void }) {
  const less = lessMotion(useSettings());
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => from?.isConnected ? from.focus({ preventScroll: true }) : undefined;
  }, []);
  return (
    <div className="sheet-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div ref={ref} tabIndex={-1} className={`sheet ${name}`} role="dialog" aria-modal="true" aria-label={title}
        initial={less ? { opacity: 0 } : { y: 34, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        transition={less ? { duration: 0.12 } : { type: 'spring', stiffness: 380, damping: 36, opacity: { duration: 0.1 } }}
        onKeyDown={(e) => {
          if (e.key !== 'Tab') return;
          const all = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, a[href], [tabindex="0"]')];
          const edge = e.shiftKey ? all[0] : all.at(-1);
          if (document.activeElement === edge || document.activeElement === ref.current && e.shiftKey) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0])?.focus(); }
        }}>
        <header className="sheet-head"><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><CloseIcon /></button></header>
        <div className="sheet-body">{children}</div>
      </motion.div>
    </div>
  );
}
