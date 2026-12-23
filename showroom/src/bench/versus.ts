import type { Session } from '../session';
import { key, lamp } from './controls';
import { icons } from './icons';
import { audition, type Bag } from './util';

/** Flick between the shipped motion and the edited one. Only there when something was edited. */
export function versusKey(b: Bag, session: Session) {
  const el = key(b, '對照原版', icons.versus(), () => {
    session.compare(!session.comparing());
    if (session.edit()) audition(session).show();
  }, 'bn-versus');
  const sync = () => { el.hidden = !session.touched; };
  b.add(
    session.options.watch(sync),
    session.edit.watch(sync),
    session.comparing.watch((on) => {
      lamp(el, on);
      el.title = on ? '現在是原版，按一下看修改後' : '對照原版';
    }),
  );
  return el;
}
