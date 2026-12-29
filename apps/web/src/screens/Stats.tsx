import { useEffect, useMemo, useState } from 'react';
import { modeOf } from '../game/modes.js';
import { setGame } from '../game/store.js';
import { groupLabel, lifetimeOf, statsOf } from '../stats/compute.js';
import { savedGames, wipe, type SavedGame } from '../stats/store.js';
import { StatsTable } from './Result.js';

/** What this device remembers. Head to head comes first: that is the one people argue about. */
export function Stats() {
  const [games, setGames] = useState<SavedGame[] | null>(null);
  const [practice, setPractice] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  useEffect(() => { void savedGames().then((g) => { setGames(g); setPractice(g.length > 0 && g.every((x) => x.practice)); }).catch(() => setGames([])); }, []);
  const shown = useMemo(() => games?.filter((g) => g.practice === practice) ?? [], [games, practice]);
  const life = useMemo(() => lifetimeOf(shown.map((g) => g.game)), [shown]);
  return (
    <main className="past">
      <div className="past-in">
        <header><h1>Past games</h1><button type="button" onClick={() => setGame({ screen: 'landing' })}>Back</button></header>
        <div className="tabs" role="group" aria-label="Which games">
          <button type="button" aria-pressed={!practice} onClick={() => setPractice(false)}>With friends</button>
          <button type="button" aria-pressed={practice} onClick={() => setPractice(true)}>Against the computer</button>
        </div>
        {games && !shown.length && <p className="line">No games yet. Finish a game and it is saved on this device.</p>}
        {shown.length > 0 && (
          <>
            {life.pairs.length > 0 && <section className="pairs-board"><h2>Head to head</h2>{life.pairs.map((h) => (
              <article key={h.key}>
                <h3>{h.name}</h3>
                <p className="score"><b>{h.wins}</b><span>you</span><i /><b>{h.losses}</b><span>{h.name}</span></p>
                {h.wins + h.losses > 0 && <div className="tug" aria-hidden="true"><i style={{ flexGrow: h.wins || 0.02 }} /><i style={{ flexGrow: h.losses || 0.02 }} /></div>}
                <p className="sub">{h.games} {h.games === 1 ? 'game' : 'games'}. You got {h.took} crore and paid {h.gave} crore. {h.stole + h.lost > 0 && `Cards stolen ${h.stole}, lost ${h.lost}.`}</p>
              </article>
            ))}</section>}
            <section className="three">
              <p><b>{life.wins}</b>of {life.games} won</p>
              <p><b>{Math.round((life.wins / life.games) * 100)}</b>percent</p>
              <p><b>{life.bestStreak}</b>wins in a row</p>
            </section>
            <section className="lines">
              <p><span>Usual place</span><b>{life.averagePlace.toFixed(1)}</b></p>
              <p><span>Wins most with</span><b>{life.favourite ? groupLabel(life.favourite) : 'None yet'}</b></p>
              {life.nemesis && <p><span>You have paid most to</span><b>{life.nemesis.name}, {life.nemesis.amount} crore</b></p>}
            </section>
            <section><h2>Games</h2><ul className="games">{shown.toReversed().slice(0, 10).map((g) => {
              const s = statsOf(g.game);
              const you = s.players[g.game.you]!;
              return (
                <li key={g.id}>
                  <button type="button" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                    <b>{you.won ? 'You won' : `${s.players[s.winner]!.name} won`}</b>
                    <span>{modeOf({ moneyToWin: 0, ...g.game.record.config })?.label ?? 'Own rules'}, {s.turns} turns, {new Date(g.savedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                  </button>
                  {open === g.id && <StatsTable stats={s} you={g.game.you} />}
                </li>
              );
            })}</ul></section>
          </>
        )}
        {games !== null && games.length > 0 && (
          <footer>{sure
            ? <><p>Every game kept here will be gone.</p><div className="answers"><button type="button" className="main" onClick={() => void wipe().then(() => { setGames([]); setSure(false); })}>Erase them</button><button type="button" onClick={() => setSure(false)}>Keep them</button></div></>
            : <button type="button" onClick={() => setSure(true)}>Erase my history</button>}
          </footer>
        )}
      </div>
    </main>
  );
}
