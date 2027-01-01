// Runs the plugin's own actions against a real Hermes gateway: one socket per profile, as Desktop does.
// stdin: {profiles:{name:{url,ticket}}, steps:[[helper, row, ...args]]}; stdout: one result per step.
import { load } from './load.mjs';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const { profiles, steps } = JSON.parse(input);
const sockets = {},
  pending = new Map(),
  opened = [];
let next = 0,
  exported;
for (const [name, { url, ticket }] of Object.entries(profiles)) {
  const ws = new WebSocket(url, ['hermes-gateway-v1', `hermes-gateway-ticket.${ticket}`]);
  sockets[name] = ws;
  ws.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data),
      [ok, no] = pending.get(id) || [];
    pending.delete(id);
    if (error) no?.(Object.assign(new Error(error.message), { data: error.data }));
    else ok?.(result);
  };
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = no;
  });
}
globalThis.activityHost = {
  profileRoutes: async () =>
    Object.keys(profiles).map((targetProfile) => ({ connectionId: 'local', targetProfile })),
  requestProfile: (route, method, params) =>
    new Promise((ok, no) => {
      const id = ++next;
      pending.set(id, [ok, no]);
      sockets[route.targetProfile].send(JSON.stringify({ id, method, params }));
    }),
  openSession: async (id, options) => opened.push([id, options]),
};
globalThis.location = { hash: '' };
globalThis.document = { createElement: () => ({ click() {} }) };
URL.createObjectURL = (blob) => {
  exported = blob;
  return '';
};
const { activityHelpers: h } = await load();
const results = [];
for (const [helper, row, ...args] of steps) {
  try {
    await h[helper](row, ...args);
    results.push(
      helper === 'exportChat'
        ? JSON.parse(await exported.text())
        : helper === 'branch'
          ? opened.at(-1)
          : 'ok',
    );
  } catch (e) {
    results.push({ error: e.message, data: e.data });
  }
}
console.log(JSON.stringify(results));
process.exit(0);
