/** The contracts that were made in Recued and are in no settings yet. Each is written down the moment it is there. So whatever comes
 *  between, a closed window or a Recued that stops answering, the next line to that Recued turns them off. */
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { writePrivately } from './config.mjs';
import { parsed } from './layout.mjs';

export const makeUnfinished = (file) => {
  const aside = `${file}.damaged`, isOne = (one) => [one?.contract_id, one?.recued].every((part) => typeof part === 'string');
  const write = (left) => { if (left.length === 0) rmSync(file, { force: true }); else writePrivately(file, `${JSON.stringify(left)}\n`); };
  /** No file is no contracts. One that cannot be read is something else: it is kept beside, for the owner to be told, and what can be read of it
   *  still counts. */
  const list = () => {
    if (!existsSync(file)) return [];
    const text = readFileSync(file, 'utf8'), kept = parsed(text), good = Array.isArray(kept) ? kept.filter(isOne) : [];
    if (!Array.isArray(kept) || good.length < kept.length) { appendFileSync(aside, `${text}\n`, { mode: 0o600 }); write(good); }
    return good;
  };
  return {
    list,
    // Manager can show a warning without attempting to recover a damaged file.
    pending: () => existsSync(file) || existsSync(aside),
    add: (one) => write([...list(), one]),
    drop: (ids) => { const all = list(), left = all.filter(({ contract_id }) => !ids.includes(contract_id)); if (left.length < all.length) write(left); },
    /** Whether some of it could not be read, and what the owner says once they have looked in Recued themselves. */
    isDamaged: () => { list(); return existsSync(aside); }, looked: () => rmSync(aside, { force: true }),
  };
};
