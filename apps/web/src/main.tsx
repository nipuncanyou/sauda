import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { useGame } from './game/store.js';
import './styles.css';

// The browser tests wait on the game's own state, not on guesses about time.
if (new URLSearchParams(location.search).has('seed')) Object.assign(window, { sauda: useGame });

createRoot(document.getElementById('root')!).render(<App />);
