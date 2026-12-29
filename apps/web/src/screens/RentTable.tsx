import { GROUP_INFO, HOTEL_RENT, HOUSE_RENT, type Group } from '@sauda/contracts';
import { cardsWord, crore } from '../game/words.js';

/** What a set earns, line by line, with the line it earns now marked. */
export function RentTable({ group, now, house = false, hotel = false }: { group: Group; now?: number | undefined; house?: boolean; hotel?: boolean }) {
  const { size, rent, bank, buildable } = GROUP_INFO[group];
  const full = rent.at(-1)!;
  const rows: [string, number, boolean][] = rent.map((n, i) => [i + 1 === size ? `All ${size} cards (complete set)` : cardsWord(i + 1), n, now === i + 1 && !(i + 1 === size && house)]);
  if (buildable) rows.push(['Complete set with a house', full + HOUSE_RENT, now === size && house && !hotel], ['Complete set with a house and hotel', full + HOUSE_RENT + HOTEL_RENT, now === size && house && hotel]);
  return (
    <table className="rent-table">
      <thead><tr><th scope="col">You own</th><th scope="col">Rent</th></tr></thead>
      <tbody>{rows.map(([label, n, on]) => <tr key={label} className={on ? 'now' : ''}><th scope="row">{label}{on && <em>now</em>}</th><td>{crore(n)}</td></tr>)}</tbody>
      <tfoot><tr><td colSpan={2}>Each card is worth {crore(bank)} when you pay with it.</td></tr></tfoot>
    </table>
  );
}
