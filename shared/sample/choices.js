/** A tiny, inspectable bridge between an offline demo and local setup.
 * No access settings, records, links or arbitrary template fields. */
const format = 'workshop-style-1';
export function styleCard({ id, name, accent }) {
  return JSON.stringify({ format, app: id, name, accent }, null, 2);
}
export function readStyle(json, kits) {
  const invalid = () => { throw new Error('Choose the small Workshop style file saved from the demo. Business data is imported separately after setup.'); };
  if (typeof json !== 'string' || json.length > 1024) invalid();
  let data;
  try { data = JSON.parse(json); } catch { invalid(); }
  if (data?.format !== format || Object.keys(data).sort().join() !== 'accent,app,format,name' ||
      !kits.some(kit => kit.id === data.app) || typeof data.name !== 'string' || !data.name.trim() ||
      data.name.length > 60 || /[\p{Cc}\p{Bidi_Control}]/u.test(data.name) ||
      typeof data.accent !== 'string' || !/^#[a-f0-9]{6}$/i.test(data.accent)) invalid();
  return { id: data.app, name: data.name.trim(), accent: data.accent };
}
