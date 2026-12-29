import { useEffect, useRef } from 'react';
import type { GameEvent } from '@sauda/contracts';
import { say, type Cast } from '../game/words.js';

/** A sentence per move, a line between turns. */
export function LogLines({ log, cast }: { log: readonly GameEvent[]; cast: Cast }) {
  const end = useRef<HTMLOListElement>(null);
  useEffect(() => { const el = end.current; if (el) el.scrollTop = el.scrollHeight; }, [log.length]);
  return (
    <ol className="log" ref={end} tabIndex={0} aria-label="What has happened">
      {log.map((e) => {
        if (e.type === 'turnStarted') return <li key={e.seq} className="turn">{say(e, cast)}</li>;
        const text = say(e, cast);
        return text ? <li key={e.seq}>{text}</li> : null;
      })}
    </ol>
  );
}
