import { useState } from 'react';
import { ACTION_INFO, ACTION_NAMES, MODES, RoomSettings, type RoomSettings as Settings } from '@sauda/contracts';
import { changes, dropTable, modeOf, modeRules, PHRASE, saveTable, savedTables, word } from '../game/modes.js';

type NumberKey = 'setsToWin' | 'moneyToWin' | 'decks' | 'startHand' | 'drawPerTurn' | 'playsPerTurn' | 'handLimit' | 'roundLimit' | 'turnSeconds' | 'nahiSeconds';
const STEPS: Partial<Record<NumberKey, number[]>> = {
  moneyToWin: [0, 5, 10, 15, 20, 25, 30, 40, 50], roundLimit: [0, 5, 10, 15, 20, 30, 50], turnSeconds: [15, 30, 45, 60, 90, 120, 180, 300], nahiSeconds: [5, 8, 12, 20, 30, 60],
};
const ROWS: [NumberKey, string][] = [
  ['setsToWin', 'Sets to win'], ['moneyToWin', 'Crore to win'], ['decks', 'Decks'], ['startHand', 'Cards dealt'], ['drawPerTurn', 'Cards taken each turn'], ['playsPerTurn', 'Cards played each turn'],
  ['handLimit', 'Cards you may keep'], ['roundLimit', 'Most rounds'], ['turnSeconds', 'Seconds for a turn'], ['nahiSeconds', 'Seconds to say no'],
];

/** Which game is on the table tonight. The names first, everything else folded away under them. */
export function RulesPicker({ settings, edit, rooms }: { settings: Settings; edit: ((s: Partial<Settings>) => void) | null; /** Doors matter only where friends join. */ rooms: boolean }) {
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState(savedTables);
  const [name, setName] = useState('');
  const mode = modeOf(settings);
  const custom = mode ? null : mine.find((t) => !changes(settings, t.settings).length);
  const differs = changes(settings);
  const text = mode ? mode.text : `${differs.join('. ')}.`;

  if (!edit) {
    return <div className="picker"><p className="picked-mode"><b>{mode?.label ?? 'Custom'}</b><span>{text}</span></p></div>;
  }
  const number = (key: NumberKey) => {
    const shape = RoomSettings.shape[key];
    const [min, max] = [shape.minValue ?? 0, shape.maxValue ?? 99];
    const value = settings[key];
    const steps = STEPS[key];
    const next = (d: 1 | -1) => (steps ? (d > 0 ? steps.find((n) => n > value) : steps.findLast((n) => n < value)) : value + d);
    // You cannot be dealt more than you may keep.
    const limit = key === 'startHand' ? Math.min(max, settings.handLimit) : max;
    const send = (n: number) => edit(key === 'handLimit' && settings.startHand > n ? { handLimit: n, startHand: n } : { [key]: n });
    const down = next(-1); const up = next(1);
    return { value: (key === 'roundLimit' || key === 'moneyToWin') && !value ? 'None' : value, down: down !== undefined && down >= min ? () => send(down) : null, up: up !== undefined && up <= limit ? () => send(up) : null };
  };
  // Called, not mounted, so the button you press stays the same button.
  const toggle = (k: 'openHands' | 'closedBanks' | 'allowOverpay' | 'locked' | 'allowSubstitutes', label: string, on: string, off: string) => (
    <div className="row"><span>{label}</span><button type="button" aria-label={`${label}: ${settings[k] ? on : off}`} className="flip" onClick={() => edit({ [k]: !settings[k] })}>{settings[k] ? on : off}</button></div>
  );
  return (
    <div className="picker">
      <div className="modes" role="group" aria-label="Which game">
        {MODES.map((m) => <button key={m.id} type="button" aria-pressed={mode?.id === m.id} onClick={() => edit(modeRules(m.id))}>{m.label}</button>)}
        {mine.map((t) => <button key={t.name} type="button" className="own" aria-pressed={custom?.name === t.name} onClick={() => edit(t.settings)}>{t.name}</button>)}
        {!mode && !custom && <button type="button" aria-pressed="true">Custom</button>}
      </div>
      <p className="mode-text">{text}</p>
      <button type="button" className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the rules' : 'Change the rules'}</button>
      {open && (
        <div className="all-rules">
          {ROWS.map(([key, label]) => { const n = number(key); return (
            <div className="row" key={key}><span>{label}</span>
              <span className="stepper">
                <button type="button" aria-label={`Fewer: ${label}`} disabled={!n.down} onClick={() => n.down?.()}>&minus;</button>
                <output aria-label={label}>{n.value}</output>
                <button type="button" aria-label={`More: ${label}`} disabled={!n.up} onClick={() => n.up?.()}>+</button>
              </span>
            </div>); })}
          {toggle('openHands', "Other players' cards", 'Everyone can see', 'Hidden')}
          {toggle('closedBanks', "Other players' money", 'Hidden', 'Everyone can see')}
          {toggle('allowOverpay', 'Paying too much', 'Allowed', 'Not allowed')}
          {rooms && toggle('locked', 'The table', 'Closed to others', 'Open to the link')}
          {rooms && toggle('allowSubstitutes', 'An empty seat', 'May be taken', 'Is kept')}
          <div className="row wide"><span>Cards in the deck</span>
            <span className="box-cards">{ACTION_NAMES.map((a) => {
              const out = settings.without.includes(a);
              return <button key={a} type="button" aria-pressed={!out} onClick={() => edit({ without: ACTION_NAMES.filter((x) => (x === a ? !out : settings.without.includes(x))) })}>{ACTION_INFO[a].label}</button>;
            })}</span>
          </div>
          {custom ? <button type="button" className="fold" onClick={() => { dropTable(custom.name); setMine(savedTables()); }}>Forget {custom.name}</button> : !mode && (
            <form className="name-table" onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (!n) return; saveTable({ name: n, settings }); setMine(savedTables()); setName(''); }}>
              <label>Name this table<input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} /></label>
              <button type="submit" disabled={!name.trim()}>Keep it</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
export { PHRASE, word };
