/** Use relative paths both from the open page and from its worker. */
export async function request(path, body, method = 'POST', screen, more = {}) {
  const raw = body instanceof ArrayBuffer;
  let reply;
  try {
    reply = await fetch(path.replace(/^\//, './'), {
      method, ...more, signal: AbortSignal.timeout(90_000),
      ...(method === 'GET' ? {} : {
        headers: { 'content-type': raw ? 'application/octet-stream' : 'application/json', 'x-screen': screen },
        body: raw ? body : JSON.stringify(body),
      }),
    });
  } catch { return { ok: false, why: 'offline' }; }
  const value = await reply.json().catch(() => null);
  if (reply.status === 401 || (location.pathname.startsWith('/staff/') && reply.status === 404 && value?.error?.code === 'not_found'))
    return { ok: false, why: 'out', lost: value?.lost === true };
  return reply.status >= 500 || value === null ? { ok: false, why: 'app' } : value;
}
