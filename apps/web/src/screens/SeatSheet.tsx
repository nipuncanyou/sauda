import { card, GROUP_INFO, type CardId, type Group, type StateView } from '@sauda/contracts';
import { rentFor, stateFromView } from '@sauda/rules';
import { CardFace } from '../render/CardFace.js';
import { GroupIcon } from '../render/GroupIcon.js';
import { legalFor } from '../game/flow.js';
import { follow, openSheet } from '../game/store.js';
import { cardLabel, cardsWord, colour, crore } from '../game/words.js';
import { RentTable } from './RentTable.js';
import { Sheet } from './Sheet.js';

function Face({ id, as }: { id: CardId; as?: Group }) {
  return <span className="card-still" role="img" aria-label={cardLabel(id)}><CardFace card={id} size="small" as={as} /></span>;
}

/** What someone has on the table, or one set of it. Your own is also where wild properties and houses are moved. */
export function SeatSheet({ view, seat, only }: { view: StateView; seat: number; only?: string | undefined }) {
  const p = view.players[seat]!;
  const mine = seat === view.you;
  const legal = mine ? legalFor(view) : [];
  const hidden = view.config.closedBanks && !mine && view.phase !== 'over';
  const bank = p.bank.toSorted((a, b) => card(b).value - card(a).value);
  const one = p.sets.find((s) => s.id === only);
  const whose = mine ? 'Your' : `${p.name}'s`;
  const hand = !one && !mine && (
    <section><h3>In hand</h3><p>{cardsWord(p.handCount)}.</p>
      {view.config.openHands && p.hand && <div className="cards-row">{p.hand.map((id) => <Face key={id} id={id} />)}</div>}
    </section>
  );
  return (
    <Sheet title={one ? `${whose} ${colour(one.group)} set` : mine ? 'What you have' : `What ${p.name} has`} name="seat-sheet">
      {view.config.openHands && hand}
      <section>
        {!one && <h3>Properties</h3>}
        {!p.sets.length && <p className="sub">Nothing on the table yet.</p>}
        {(one ? [one] : p.sets).map((s) => {
          const { size } = GROUP_INFO[s.group];
          const full = s.cards.length === size;
          const wilds = s.cards.filter((id) => legal.some((a) => a.type === 'moveWild' && a.card === id));
          const houses = legal.filter((a) => a.type === 'moveBuildings' && a.fromSet === s.id);
          return (
            <div key={s.id} className="set-line">
              <p><GroupIcon group={s.group} />{!one && <b>{colour(s.group)}</b>}<span>{s.cards.length} of {size} cards{full ? '. Complete' : ''}.</span></p>
              {one && s.cards.length > 0 && <p>{mine ? 'You get' : `${p.name} gets`} {crore(rentFor(stateFromView(view), seat, s.group))} rent for it now.</p>}
              <div className="cards-row">{[...s.cards, s.house, s.hotel].filter((id) => id !== null).map((id) => <Face key={id} id={id} as={s.group} />)}</div>
              <RentTable group={s.group} now={s.cards.length} house={!!s.house} hotel={!!s.hotel} />
              {(wilds.length > 0 || houses.length > 0) && (
                <div className="moves">
                  {wilds.map((id, i) => <button key={id} type="button" onClick={() => follow({ card: id, type: 'moveWild', picks: {}, asked: [] })}>Change the colour of the wild property{wilds.length > 1 ? ` ${i + 1}` : ''}</button>)}
                  {houses.length > 0 && <button type="button" onClick={() => {
                    const [to] = houses;
                    // One flow per set of buildings: the first question is where to.
                    follow({ card: null, type: 'moveBuildings', picks: houses.length === 1 && to!.type === 'moveBuildings' ? { toSet: to!.toSet } : {}, asked: [] });
                  }}>Move the house</button>}
                </div>
              )}
            </div>
          );
        })}
        {one && <div className="big-answers"><button type="button" onClick={() => openSheet({ seat })}>See everything {mine ? 'you have' : `${p.name} has`}</button></div>}
      </section>
      {!one && (
        <section>
          <h3>Bank</h3>
          {hidden ? <p>{cardsWord(p.bankCount)}. Money is private, so you cannot see how much.</p>
            : bank.length ? <><p>{crore(bank.reduce((n, id) => n + card(id).value, 0))}{mine && view.config.closedBanks ? '. Only you can see this.' : '.'}</p><div className="cards-row">{bank.map((id) => <Face key={id} id={id} />)}</div></>
            : <p className="sub">Empty.</p>}
        </section>
      )}
      {!view.config.openHands && hand}
    </Sheet>
  );
}
