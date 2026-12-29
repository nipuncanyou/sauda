import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { GROUP_INFO, type StateView } from '@sauda/contracts';
import { CardFace } from '../render/CardFace.js';
import { lessMotion, useSettings } from '../game/settings.js';
import { goHome, openSheet, useGame } from '../game/store.js';
import { cardLabel, castOf } from '../game/words.js';
import { groupLabel, statsOf, type GameStats, type PlayerStats } from '../stats/compute.js';
import { Ending } from './Ending.js';
import { LogLines } from './Log.js';
import { MoneyRace, Standings } from './Numbers.js';

const ROWS: [string, (p: PlayerStats) => string | number][] = [
  ['Finished', (p) => p.place], ['Sets completed', (p) => p.setsCompleted], ['Rent received', (p) => p.rentCollected], ['Rent paid', (p) => p.rentPaid],
  ['Cards taken from others', (p) => p.cardsStolen], ['Sets stolen', (p) => p.setsStolen], ['Said no', (p) => p.nahiPlayed], ['Was told no', (p) => p.nahiTaken],
  ['Biggest payment asked', (p) => p.biggestCharge], ['Turns', (p) => p.turns], ['Complete sets at the end', (p) => p.heldSets.map(groupLabel).join(', ') || 'None'], ['Crore on the table at the end', (p) => p.heldValue],
];

/** What decided it, in three numbers: whatever the winner did most, compared with the rest. */
export function deciding(s: GameStats): [string, string][] {
  const w = s.players[s.winner]!;
  const all: [number, string, string][] = [
    [w.rentCollected * 1.2, `${w.rentCollected}`, 'crore of rent received'],
    [w.setsStolen * 14, `${w.setsStolen}`, w.setsStolen === 1 ? 'set stolen' : 'sets stolen'],
    [w.cardsStolen * 6, `${w.cardsStolen}`, w.cardsStolen === 1 ? 'card taken' : 'cards taken'],
    [w.nahiPlayed * 7, `${w.nahiPlayed}`, w.nahiPlayed === 1 ? 'time said no' : 'times said no'],
    [w.heldValue * 0.4, `${w.heldValue}`, 'crore on the table'],
    [5, `${w.turns}`, w.turns === 1 ? 'turn' : 'turns'],
    [w.setsCompleted * 3, `${w.setsCompleted}`, w.setsCompleted === 1 ? 'set completed' : 'sets completed'],
  ];
  return all.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, n, what]) => [n, what]);
}

export function StatsTable({ stats, you }: { stats: GameStats; you: number }) {
  const people = [...stats.players].sort((a, b) => a.place - b.place);
  return (
    <div className="stats-scroll" tabIndex={0} role="region" aria-label="Every number">
      <table className="stats">
        <thead><tr><th /> {people.map((p) => <th key={p.seat} scope="col" className={p.seat === you ? 'you' : ''}>{p.seat === you ? 'You' : p.name}</th>)}</tr></thead>
        <tbody>{ROWS.map(([label, f]) => <tr key={label}><th scope="row">{label}</th>{people.map((p) => <td key={p.seat} className={p.seat === you ? 'you' : ''}>{f(p)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Result({ view }: { view: StateView }) {
  const table = useGame((s) => s.table)!;
  const room = useGame((s) => s.room);
  const log = useGame((s) => s.log);
  const notes = useGame((s) => s.notes);
  const less = lessMotion(useSettings());
  const [stats, setStats] = useState<GameStats | null>(null);
  const [failed, setFailed] = useState(false);
  const [every, setEvery] = useState(false);
  useEffect(() => {
    let on = true;
    void (async () => { for (let i = 0; i < 6; i++) { const g = await table.finished(); if (g || !on) return g; await new Promise((ok) => setTimeout(ok, 900)); } return null; })().then((g) => { if (!on) return; if (g) setStats(statsOf({ ...g, players: g.players.map((p, i) => ({ ...p, name: view.players[i]!.name })) })); else setFailed(true); }).catch(() => on && setFailed(true));
    return () => { on = false; };
  }, [table, view]);
  const w = view.players[view.winner!]!;
  const mine = view.winner === view.you;
  const won = log.findLast((e) => e.type === 'won');
  const full = w.sets.filter((s) => s.cards.length === GROUP_INFO[s.group].size);
  const how = won?.type !== 'won' || won.by === 'sets' ? `With ${full.length || view.config.setsToWin} complete ${(full.length || view.config.setsToWin) === 1 ? 'set' : 'sets'}${won?.type === 'won' && won.money ? ` and ${won.money} crore in the bank` : ''}.` : won.by === 'rounds' ? 'That was the last round. The best table wins.' : 'There are no cards left to play. The best table wins.';
  // Only for a game that has just ended, not one found over after a reload.
  const [ending, setEnding] = useState(() => !won || table.now() - won.at < 20_000);
  const place = stats?.players[view.you]?.place;
  const show = full.length ? full : w.sets;
  const host = room?.members.find((m) => m.you)?.host ?? false;
  const three = useMemo(() => (stats ? deciding(stats) : null), [stats]);
  const beat = (delay: number) => (less ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.12 } } : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { type: 'spring' as const, stiffness: 300, damping: 34, delay } });
  return (
    <main className={`result ${mine ? 'mine' : ''}`}>
      {ending && <Ending won={mine} name={w.name} onDone={() => setEnding(false)} />}
      <div className="result-in">
        {!ending && <><motion.header {...beat(0)} className="cloth">
          <h1>{mine ? 'You win!' : `${w.name} wins`}</h1>
          <p>{how}{!mine && place ? ` You came ${['1st', '2nd', '3rd', '4th', '5th'][place - 1]} of ${view.players.length}.` : ''}</p>
          <div className="won-sets">{show.map((s) => (
            <div key={s.id} role="img" aria-label={`${GROUP_INFO[s.group].label}: ${s.cards.map(cardLabel).join('; ')}`}>{s.cards.map((id) => <span key={id}><CardFace card={id} size="small" as={s.group} /></span>)}</div>
          ))}</div>
        </motion.header>
        {three && <motion.section {...beat(0.35)}><h2>{mine ? 'How you won' : `How ${w.name} won`}</h2><div className="three">{three.map(([n, what]) => <p key={what}><b>{n}</b>{what}</p>)}</div></motion.section>}
        <motion.div {...beat(0.6)} className="rest">
          <div className="answers">
            {host ? <><button type="button" className="main" onClick={() => table.lobby({ type: 'rematch' })}>Deal again</button><button type="button" onClick={() => table.lobby({ type: 'backToLobby' })}>Change the game</button></> : <p>The host can start another game.</p>}
            <button type="button" onClick={goHome}>Leave</button>
          </div>
          {stats && <><section><h2>Who did what</h2><Standings stats={stats} you={view.you} config={view.config} /></section>
            <section><MoneyRace stats={stats} you={view.you} goal={view.config.moneyToWin} /></section>
            <button type="button" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Hide the full table' : 'See every number'}</button>
            {every && <StatsTable stats={stats} you={view.you} />}</>}
          {failed && <p className="sub">The numbers for this game could not be loaded.</p>}
          {view.reveal && (
            <section className="hands"><h2>Left in hand</h2>{view.players.map((p) => (
              <div key={p.seat}><h3>{p.seat === view.you ? 'You' : p.name}</h3><div className="cards-row">{view.reveal!.hands[p.seat]!.map((id) => <span key={id} className="card-still" role="img" aria-label={cardLabel(id)}><CardFace card={id} size="small" /></span>)}{!view.reveal!.hands[p.seat]!.length && <p className="sub">Nothing.</p>}</div></div>
            ))}</section>
          )}
          <section><h2>What happened</h2><LogLines log={log} cast={castOf(view, notes)} /></section>
          <button type="button" onClick={() => openSheet('rules')}>All the rules of this game</button>
        </motion.div></>}
      </div>
    </main>
  );
}
