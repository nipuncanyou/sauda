import {
  ACTION_INFO, ACTION_NAMES, DEFAULT_RULES, deckOf, GROUP_INFO, GROUPS, HOTEL_RENT, HOUSE_RENT,
  type Card, type RulesConfig,
} from '@sauda/contracts';
import { CardFace } from '../render/CardFace.js';
import { GroupIcon } from '../render/GroupIcon.js';
import { changes, modeOf, word } from '../game/modes.js';
import { openSheet } from '../game/store.js';
import { cardsWord, colour, crore, list, textOf, titleOf } from '../game/words.js';
import { RentTable } from './RentTable.js';
import { Sheet } from './Sheet.js';

const TABS = [['help', 'How to play'], ['cards', 'All cards'], ['rules', 'Every rule']] as const;
type Tab = (typeof TABS)[number][0];
const low = (n: number) => word(n).toLowerCase();

/** Help, one tap from the table. Built from the numbers the engine uses for this very game, so it cannot disagree with it. */
export function HelpSheet({ tab, config = DEFAULT_RULES }: { tab: Tab; config?: RulesConfig | undefined }) {
  return (
    <Sheet key={tab} title="Help" name="rules">
      <div className="tabs" role="group" aria-label="Help pages">{TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={id === tab} onClick={() => openSheet(id)}>{label}</button>)}</div>
      {tab === 'help' ? <HowTo c={config} /> : tab === 'cards' ? <AllCards c={config} /> : <EveryRule c={config} />}
    </Sheet>
  );
}

function HowTo({ c }: { c: RulesConfig }) {
  return (
    <ol className="steps">
      <li><b>The goal.</b> Be the first to have {c.setsToWin} complete {c.setsToWin === 1 ? 'set' : 'sets'} of property{c.moneyToWin > 0 && ` and ${c.moneyToWin} crore in your bank`}. A set is every card of one colour, such as all 3 Red cards.</li>
      <li><b>Take {cardsWord(c.drawPerTurn)}.</b> Every turn starts this way.</li>
      <li><b>Play up to {cardsWord(c.playsPerTurn)}.</b> Tap a card in your hand to read it. You can put a property on the table, put money in the bank, or play a card that does something.</li>
      <li><b>Get paid.</b> A Rent card makes other players pay you for your properties. The more of a colour you own, the more they pay.</li>
      <li><b>Pay others.</b> When you owe money you pay with cards from your bank or your properties, never from your hand. No change is given.</li>
      <li><b>Say no.</b> If someone uses a card against you and you have a {'\u201c'}Say no{'\u201d'} card, you can cancel it.</li>
      <li><b>End your turn.</b> You can keep {cardsWord(c.handLimit)} in your hand. Throw away any more than that.</li>
      <li><b>Stuck?</b> Tap any card, set or player on the table to see what it is and what it earns.</li>
    </ol>
  );
}

function AllCards({ c }: { c: RulesConfig }) {
  const deck = deckOf(c.decks, c.without);
  const kinds = (f: (x: Card) => boolean, key: (x: Card) => string) => {
    const seen = new Map<string, { card: Card; n: number }>();
    for (const x of deck) if (f(x)) { const k = key(x); const r = seen.get(k); if (r) r.n++; else seen.set(k, { card: x, n: 1 }); }
    return [...seen.values()];
  };
  const Row = ({ card: x, n }: { card: Card; n: number }) => (
    <li><span className="card-still"><CardFace card={x.id} size="small" /></span><div><b>{titleOf(x)}</b><p>{textOf(x)}</p><small>{x.kind !== 'money' && (x.value ? `Worth ${crore(x.value)}. ` : 'Cannot be used to pay. ')}{n} in the deck.</small></div></li>
  );
  return (
    <>
      <section><h3>Cards that do something</h3><ul className="card-list">{kinds((x) => x.kind === 'action', (x) => (x as { action: string }).action).map((r) => <Row key={r.card.id} {...r} />)}</ul></section>
      <section><h3>Rent cards</h3><ul className="card-list">{kinds((x) => x.kind === 'rent', titleOf).map((r) => <Row key={r.card.id} {...r} />)}</ul></section>
      <section><h3>Properties</h3>
        <ul className="card-list">{GROUPS.map((g) => (
          <li key={g}><span className="card-still"><CardFace card={deck.find((x) => x.kind === 'property' && x.group === g)!.id} size="small" /></span>
            <div><b>{colour(g)}</b><p>{list(GROUP_INFO[g].cities.map(([, name]) => name))}.</p><RentTable group={g} /></div></li>
        ))}</ul>
      </section>
      <section><h3>Wild properties</h3><ul className="card-list">{kinds((x) => x.kind === 'wild', titleOf).map((r) => <Row key={r.card.id} {...r} />)}</ul></section>
      <section><h3>Money</h3><ul className="card-list">{kinds((x) => x.kind === 'money', titleOf).map((r) => <Row key={r.card.id} {...r} />)}</ul></section>
    </>
  );
}

function EveryRule({ c }: { c: RulesConfig }) {
  const mode = modeOf(c);
  const differs = changes(c);
  const deck = deckOf(c.decks, c.without);
  const count = (f: (x: Card) => boolean) => deck.filter(f).length;
  return (
    <>
      <p className="mode-line"><b>{mode?.label ?? 'Your own rules'}.</b> {mode ? mode.text : `${differs.join('. ')}.`}</p>
      <section>
        <h3>Winning</h3>
        <p>{word(c.setsToWin)} complete {c.setsToWin === 1 ? 'set' : `sets in ${low(c.setsToWin)} different colours`}{c.moneyToWin > 0 && `, and at least ${c.moneyToWin} crore in your bank`}. {c.winCheck === 'immediate' ? `You win the moment you have ${c.moneyToWin ? 'both' : 'them'}, even on someone else's turn.` : 'It counts only on your own turn.'}</p>
        {c.moneyToWin > 0 && <p>Only cards in your bank count as money. Houses, hotels and properties on the table do not.</p>}
        {c.roundLimit > 0 && <p>After {c.roundLimit} rounds the best table wins: most complete sets, then most value on the table, then most properties.</p>}
        {c.stuckGame === 'tiebreak' && <p>If the cards run out and nobody plays a card for a whole round, the best table wins the same way.</p>}
      </section>
      <section>
        <h3>Your turn</h3>
        <p>Take {cardsWord(c.drawPerTurn)}. If your hand is empty, take {Math.max(5, c.drawPerTurn)}. Then play up to {cardsWord(c.playsPerTurn)}.</p>
        <p>Changing the colour of a wild property, or moving a house, is free. You can do it only on your turn.</p>
        <p>You have {c.turnSeconds} seconds a turn{c.extensions ? `, and can ask for ${c.extensionSeconds} more ${c.extensions === 1 ? 'once' : `up to ${c.extensions} times`}` : ''}.</p>
      </section>
      <section>
        <h3>Rent</h3>
        <table className="rents">
          <thead><tr><th>Colour</th><th>Rent in crore for 1, 2, 3, 4 cards</th></tr></thead>
          <tbody>{GROUPS.map((g) => { const i = GROUP_INFO[g]; return (
            <tr key={g}><th scope="row"><GroupIcon group={g} />{i.label}</th><td>{i.rent.map((n, k) => <span key={k} className={k === i.rent.length - 1 ? 'full' : ''}>{n}</span>)}</td></tr>
          ); })}</tbody>
        </table>
        <p>The marked number is for the complete set. A house adds {crore(HOUSE_RENT)} and a hotel {crore(HOTEL_RENT)} more. Neither goes on {GROUPS.filter((g) => !GROUP_INFO[g].buildable).map(colour).join(' or ')}.</p>
        <p>A two-colour rent card is paid by every other player, an any-colour card by one player you choose. At most two {'\u201c'}Double the rent{'\u201d'} cards go with one rent card.</p>
      </section>
      <section>
        <h3>Paying</h3>
        <p>{c.allowOverpay ? 'You may pay too much, but no change is given.' : 'You may not add a card that is not needed.'} If you cannot pay it all, you give what you have on the table and owe nothing more.</p>
        <p>{c.anyWildPays ? 'The any-colour wild property goes only when you give everything.' : 'The any-colour wild property is never used to pay.'} If you pay with a card from a complete set, the set is no longer complete. A house on it stays, but earns nothing until the set is complete again.</p>
        <p>You have {c.nahiSeconds} seconds to say no and {c.paySeconds} seconds to pay. After that the table does it for you.</p>
        <p>{c.closedBanks ? 'Money is private: others see how many cards are in your bank, not how much.' : 'Everyone can see everyone\'s money.'}{c.openHands ? ' Everyone plays with their cards face up.' : ''}</p>
      </section>
      <section>
        <h3>The deck</h3>
        <p>{deck.length} cards{c.decks > 1 ? ` from ${low(c.decks)} decks` : ''}: {count((x) => x.kind === 'money')} money, {count((x) => x.kind === 'property')} property, {count((x) => x.kind === 'wild')} wild property, {count((x) => x.kind === 'rent')} rent and {count((x) => x.kind === 'action')} other cards.{c.without.length ? ` Left out: ${list(ACTION_NAMES.filter((a) => c.without.includes(a)).map((a) => ACTION_INFO[a].label))}.` : ''}</p>
      </section>
    </>
  );
}
