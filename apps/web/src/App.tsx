import { useCallback, useEffect, useState } from 'react';
import { FaceDefs } from './render/CardFace.js';
import { codeInAddress, goHome, learn, leaveTable, openSheet, resume, setGame, useGame } from './game/store.js';
import { castOf } from './game/words.js';
import { rulesLine } from './game/modes.js';
import { DEFAULT_RULES } from '@sauda/contracts';
import { unlockSound } from './sound/index.js';
import { Coach, LessonDone } from './screens/Coach.js';
import { Landing } from './screens/Landing.js';
import { Lobby } from './screens/Lobby.js';
import { LogLines } from './screens/Log.js';
import { Result } from './screens/Result.js';
import { HelpSheet } from './screens/Rules.js';
import { SeatSheet } from './screens/SeatSheet.js';
import { SettingsSheet } from './screens/Settings.js';
import { Sheet } from './screens/Sheet.js';
import { useEscape } from './screens/Slip.js';
import { Stats } from './screens/Stats.js';
import { TableScreen } from './screens/TableScreen.js';
import { Title } from './screens/Title.js';

let tried = false;
/** Out of the room without giving up the seat, which is in use elsewhere. */
const goBack = () => { leaveTable(); history.replaceState(null, '', '/'); setGame({ screen: 'landing' }); };

export function App() {
  const { screen, room, view, ended, sheet, notice, log, notes, elsewhere, table, linkUp } = useGame();
  const [titled, setTitled] = useState(0);
  const game = room?.gameNumber ?? 0;
  const done = useCallback(() => setTitled(game), [game]);
  useEscape();
  useEffect(() => {
    if (!tried) { tried = true; const code = codeInAddress(); if (code) resume(code); }
    const wake = () => void unlockSound();
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
    return () => { removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); };
  }, []);

  const lesson = table?.lesson ?? false;
  const config = view?.config ?? (room ? { ...DEFAULT_RULES, ...room.settings } : undefined);
  return (
    <>
      <FaceDefs />
      {screen === 'landing' && <Landing />}
      {screen === 'stats' && <Stats />}
      {screen === 'room' && !room && <main className="waiting"><p role="status">{linkUp ? 'Finding your seat.' : 'No answer yet. Trying again.'}</p><button type="button" onClick={() => { goHome(); }}>Leave</button></main>}
      {screen === 'room' && room && !view && !lesson && <Lobby room={room} />}
      {screen === 'room' && view && !ended && <TableScreen view={view} />}
      {screen === 'room' && view && ended && (lesson ? <LessonDone /> : <Result view={view} />)}
      {screen === 'room' && view && !ended && lesson && !sheet && <Coach view={view} />}
      {screen === 'room' && view && !lesson && titled !== game && view.turn.number === 1 && <Title onDone={done} />}

      {(sheet === 'help' || sheet === 'cards' || sheet === 'rules') && <HelpSheet tab={sheet} config={config} />}
      {sheet === 'settings' && <SettingsSheet />}
      {sheet === 'log' && view && <Sheet title="What happened" name="log-sheet"><LogLines log={log} cast={castOf(view, notes)} /></Sheet>}
      {sheet === 'menu' && (
        <Sheet title="Menu" name="menu">
          {config && <p className="sub">{rulesLine(config)}.</p>}
          <div className="menu-lines">
            {view && <button type="button" onClick={() => openSheet('log')}>What happened</button>}
            <button type="button" onClick={() => openSheet('help')}>How to play</button>
            <button type="button" onClick={() => openSheet('cards')}>All cards</button>
            <Sure when={!!view && !ended} label="Tutorial" sure="Stop this game and start the tutorial" go={learn} />
            <button type="button" onClick={() => openSheet('settings')}>Settings</button>
            <Sure when={!!view && !ended} label="Leave" sure="Yes, leave this game" go={goHome} />
          </div>
        </Sheet>
      )}
      {typeof sheet === 'object' && sheet && view && <SeatSheet view={view} seat={sheet.seat} only={sheet.set} />}
      {elsewhere && (
        <Sheet title="Open on another screen" name="menu" onClose={goBack}>
          <p>This seat is being played on another tab or phone.</p>
          <div className="answers"><button type="button" className="main" onClick={() => table?.playHere()}>Play here</button><button type="button" onClick={goBack}>Leave it there</button></div>
        </Sheet>
      )}
      {notice && <div className="notice" role="alert" onClick={() => setGame({ notice: null })}>{notice}</div>}
      <div className="turn-phone" role="alertdialog" aria-label="Turn your phone upright"><i /><p>Turn your phone upright.</p></div>
    </>
  );
}

/** Asks once more, where a game would be lost. */
function Sure({ when, label, sure, go }: { when: boolean; label: string; sure: string; go: () => void }) {
  const [asked, setAsked] = useState(false);
  return <button type="button" className={asked ? 'warn' : ''} onClick={() => (when && !asked ? setAsked(true) : go())}>{asked ? sure : label}</button>;
}
