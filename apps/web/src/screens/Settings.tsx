import { Table3D } from '../render/tier.js';
import { useSettings, type Settings } from '../game/settings.js';
import { Sheet } from './Sheet.js';

function Choice<K extends keyof Settings>({ name, label, options }: { name: K; label: string; options: [Settings[K], string][] }) {
  const value = useSettings((s) => s[name]);
  const set = useSettings((s) => s.set);
  return (
    <fieldset className="choice"><legend>{label}</legend>
      <div>{options.map(([v, text]) => <button key={text} type="button" aria-pressed={v === value} onClick={() => set({ [name]: v } as Partial<Settings>)}>{text}</button>)}</div>
    </fieldset>
  );
}

export function SettingsSheet() {
  return (
    <Sheet title="Settings" name="settings">
      <Choice name="sound" label="Sound" options={[[true, 'On'], [false, 'Off']]} />
      <Choice name="motion" label="Movement" options={[['system', 'Same as this device'], ['full', 'Full'], ['less', 'Less']]} />
      <Choice name="contrast" label="High contrast" options={[[false, 'Off'], [true, 'On']]} />
      <Choice name="text" label="Text size" options={[[1, 'Normal'], [1.25, 'Larger'], [1.5, 'Large'], [2, 'Double']]} />
      {Table3D && <Choice name="tier" label="Table" options={[['auto', 'Best for this device'], ['flat', 'Flat']]} />}
    </Sheet>
  );
}
