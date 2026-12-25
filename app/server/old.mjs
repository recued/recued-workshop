/** How long pictures are kept: a video 90 days after its thing has left the board, a photo for good, or what the layout says.
 *  The app remembers which thing each one belongs to, a line for each, and when it first saw that thing gone. */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { writePrivately } from './config.mjs';

const DAY = 86_400_000;
/** 0 days means for good. A paper is kept for good whatever the layout says: somebody may have to show it years later. */
const daysOf = (layout) => ({ video: layout.pictures?.keep_video_days ?? 90, photo: layout.pictures?.keep_photo_days ?? 0, paper: 0 });

export const makeOld = ({ list, left: leftFile, shop, pictures, now = Date.now, log = () => {} }) => {
  /** `layout/id` → { thing, kind }, and `layout/thing` → when it was first seen gone. */
  const known = new Map(existsSync(list) ? readFileSync(list, 'utf8').split('\n').filter(Boolean).map((line) => { const [name, thing, kind] = line.split(' '); return [name, { thing, kind }]; }) : []);
  let left = new Map();
  if (existsSync(leftFile)) try { left = new Map(Object.entries(JSON.parse(readFileSync(leftFile, 'utf8')))); } catch (error) { log(`${leftFile}: ${error.message}`); }
  if (!existsSync(list)) writePrivately(list, '');
  return {
    add: (layout, id, thing, kind) => { const name = `${layout}/${id}`; if (known.has(name) || /\s/.test(thing)) return; known.set(name, { thing, kind }); appendFileSync(list, `${name} ${thing} ${kind}\n`); },
    tidy: async () => {
      const before = known.size;
      for (const [layoutId, { layout }] of shop.layouts()) {
        const days = daysOf(layout), board = layout.screens.find((screen) => screen.block === 'board');
        if (!board || (days.video === 0 && days.photo === 0)) continue;
        await shop.readBoard(board.from);
        // Only a board that was read just now says what is gone. One that could not be read says nothing.
        const read = shop.board(board.from);
        if (read === null || now() - read.at > 60_000 || !Array.isArray(read.data?.rows)) continue;
        const there = new Set(read.data.rows.map((row) => row.id));
        for (const [name, { thing, kind }] of [...known]) {
          if (!name.startsWith(`${layoutId}/`)) continue;
          const key = `${layoutId}/${thing}`;
          if (there.has(thing)) { left.delete(key); continue; }
          if (!left.has(key)) left.set(key, now());
          if (days[kind] > 0 && now() - left.get(key) > days[kind] * DAY) { await pictures.remove(layoutId, name.slice(layoutId.length + 1)); known.delete(name); }
        }
      }
      const things = new Set([...known].map(([name, one]) => `${name.slice(0, name.lastIndexOf('/'))}/${one.thing}`));
      for (const key of [...left.keys()]) if (!things.has(key)) left.delete(key);
      writePrivately(leftFile, JSON.stringify(Object.fromEntries(left)));
      if (known.size < before) { writePrivately(list, [...known].map(([name, one]) => `${name} ${one.thing} ${one.kind}\n`).join('')); log(`Deleted ${before - known.size} old pictures.`); }
    },
  };
};
