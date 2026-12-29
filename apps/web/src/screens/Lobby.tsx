import { useEffect, useRef, useState } from 'react';
import type { RoomSettings, RoomView } from '@sauda/contracts';
import { changes, keepSetup, lastSetup } from '../game/modes.js';
import { goHome, openSheet, useGame } from '../game/store.js';
import { MenuIcon } from './icons.js';
import { RulesPicker } from './RulesPicker.js';

/** The table before the cards: who is here, and which game it is. */
export function Lobby({ room }: { room: RoomView }) {
  const table = useGame((s) => s.table)!;
  const linkUp = useGame((s) => s.linkUp);
  const [copied, setCopied] = useState(false);
  const me = room.members.find((m) => m.you);
  const host = me?.host ?? false;
  const seats = room.members.length;
  const waiting = room.members.filter((m) => !m.ready && !m.host && m.connected);
  // The server gives away the chair of anyone gone for two minutes when the game starts.
  const away = room.members.filter((m) => !m.ready && !m.host && !m.connected);
  const canStart = seats >= 2 && waiting.length === 0;

  // A host's table comes out the way they left it.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !host || room.gameNumber > 0) return;
    asked.current = true;
    const last = lastSetup();
    if (last && table.invite && changes(last, room.settings).length) table.lobby({ type: 'settings', settings: { ...last, locked: false } });
  }, [host, room, table]);
  // The host is ready by starting.
  useEffect(() => { if (host && me && !me.ready) table.lobby({ type: 'ready', ready: true }); }, [host, me, table]);

  const edit = (s: Partial<RoomSettings>) => { table.lobby({ type: 'settings', settings: s }); keepSetup({ ...room.settings, ...s }); };
  async function share() {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Sauda', url: table.invite! });
      else { await navigator.clipboard.writeText(table.invite!); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* The reader closed the share sheet. The code is still on the screen. */ }
  }
  return (
    <main className="lobby">
      <div className="lobby-in">
        <header className="lobby-head">
          <button type="button" onClick={goHome}>Leave</button>
          <button type="button" className="icon-button" aria-label="Menu" onClick={() => openSheet('menu')}><MenuIcon /></button>
        </header>
        {table.invite && (
          <section className="cloth code-cloth">
            <p className="room-code" aria-label={`Table code ${[...room.code].join(' ')}`}>{room.code}</p>
            <button type="button" onClick={() => void share()}>{copied ? 'Copied' : 'Copy the link'}</button>
          </section>
        )}
        <section className="seats" aria-label="Who is playing">
          {room.members.map((m, i) => (
            <div key={i} className={`chair ${m.you ? 'you' : ''}`}><b>{m.name}</b>
              {m.bot ? (host ? <button type="button" aria-label={`Remove ${m.name}`} onClick={() => table.lobby({ type: 'removeBot', index: i })}>Remove</button> : <span>Computer</span>)
                : <span>{m.host ? 'Host' : !m.connected ? 'Away' : m.ready ? 'Ready' : 'Not ready yet'}</span>}
            </div>
          ))}
          {host && seats < 5 && <button type="button" className="add-bot" onClick={() => table.lobby({ type: 'addBot' })}>Add a computer player</button>}
          {seats < 5 && table.invite && <p className="sub">{5 - seats} {5 - seats === 1 ? 'chair is' : 'chairs are'} free. Send friends the link{host ? ', or add a computer player' : ''}.</p>}
        </section>
        <section aria-label="Which game"><RulesPicker settings={room.settings} edit={host ? edit : null} rooms={table.invite !== null} /></section>
        <footer className="lobby-foot">
          {host ? (
            <>
              <button type="button" className="main" disabled={!canStart || !linkUp} onClick={() => table.lobby({ type: 'start' })}>Start the game</button>
              <p>{seats < 2 ? 'You need at least one more player.' : waiting.length ? `Waiting for ${waiting.map((m) => m.name).join(', ')}.` : away.length ? `${away.map((m) => m.name).join(', ')} left. You can start without them 2 minutes after they went.` : ''}</p>
            </>
          ) : (
            <>
              <button type="button" className="main" aria-pressed={me?.ready} onClick={() => table.lobby({ type: 'ready', ready: !me?.ready })}>{me?.ready ? 'I am not ready' : 'I am ready'}</button>
              <p>{me?.ready ? 'Waiting for the host to start.' : ''}</p>
            </>
          )}
        </footer>
      </div>
    </main>
  );
}
