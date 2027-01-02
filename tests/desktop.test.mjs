import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load, stub } from './load.mjs';

globalThis.activityHost = {
  state: {
    profile: 'profile',
    focusedStoredSessionId: 'focused',
    gatewayProfile: 'gatewayProfile',
    focusedSessionOwner: { get: () => null },
    connectionId: { get: () => 'vm' },
  },
};
const { default: plugin, activityHelpers: h } = await load();
globalThis.bundles = h.bundles;
// Every node of a rendered tree, with the plugin's own rows expanded.
const own = ['Entry', 'ThreadMenu', 'Projects', 'Appearance'];
const nodes = (n) =>
  Array.isArray(n)
    ? n.flatMap(nodes)
    : !n || typeof n !== 'object'
      ? []
      : [n, ...nodes(own.includes(n.type?.name) ? n.type(n.props) : n.props?.children)];
const text = (n) =>
  Array.isArray(n)
    ? n.map(text).join('')
    : n && typeof n === 'object'
      ? text(own.includes(n.type?.name) ? n.type(n.props) : n.props?.children)
      : typeof n === 'string'
        ? n
        : '';
const byClass = (tree, name) =>
  nodes(tree).filter((n) => n.props?.className?.split(' ').includes(name));
const item = (tree, label) => nodes(tree).find((n) => n.props?.onSelect && text(n) === label);
function mount(view = {}) {
  const values = new Map([['view', view]]);
  let pane;
  globalThis.document = { createElement: () => ({ remove() {} }), head: { appendChild() {} } };
  const ctx = {
    i18n: { register() {}, t: () => 'Activity' },
    register: (p) => (pane = p),
    onDispose() {},
    storage: {
      get: (k, d) => (values.has(k) ? values.get(k) : d),
      set: (k, v) => values.set(k, v),
    },
  };
  plugin.register(ctx);
  return { values, render: () => pane.render().type({ ctx }) };
}

test('registers a fixed-header bottom pane and persists the view', () => {
  const styles = [],
    values = new Map();
  globalThis.document = {
    createElement: () => ({ remove() {} }),
    head: { appendChild: (node) => styles.push(node) },
  };
  let pane, dispose;
  const ctx = {
    i18n: { register() {}, t: () => 'Activity' },
    register: (p) => (pane = p),
    onDispose: (f) => (dispose = f),
    storage: {
      get: (k, d) => (values.has(k) ? values.get(k) : d),
      set: (k, v) => values.set(k, v),
    },
  };
  plugin.register(ctx);
  assert.equal(pane.id, 'pane-bottom');
  assert.deepEqual(pane.data.dock, { pane: 'sessions', pos: 'bottom' });
  assert.equal(pane.data.headerVeto, true);
  assert.equal(pane.data.height, '40vh');
  assert.equal(pane.data.maxHeight, undefined);
  assert.equal(pane.data.collapsible, true);
  const tree = pane.render().type({ ctx });
  assert.equal(tree.props.className, 'portal-sidebar activity-sidebar');
  const menu = tree.props.children[0].props.children[1];
  const trigger = menu.props.children[0].props.children;
  let dispatched;
  globalThis.MouseEvent = class {
    constructor(type, options) {
      this.type = type;
      Object.assign(this, options);
    }
  };
  trigger.props.onClick({
    currentTarget: {
      getBoundingClientRect: () => ({ left: 12, bottom: 34 }),
      dispatchEvent: (e) => {
        dispatched = e;
      },
    },
  });
  assert.deepEqual(
    [dispatched.type, dispatched.bubbles, dispatched.clientX, dispatched.clientY],
    ['contextmenu', true, 12, 34],
  );
  const grouping = menu.props.children[1].props.children[0];
  let prevented = false;
  grouping.props.children[1].props.children[1].props.onSelect({
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(values.get('view').grouping, 'project');
  const scope = item(menu, 'Include all profiles');
  scope.props.onSelect({ preventDefault() {} });
  assert.equal(values.get('view').allProfiles, true);
  const restored = pane.render().type({ ctx });
  assert.equal(item(restored, 'Include all profiles').props.checked, true);
  dispose?.();
});

test('plugin storage tracks first observation, later activity and consultation', async () => {
  const values = new Map(),
    storage = {
      get: (k, d) => (values.has(k) ? values.get(k) : d),
      set: (k, v) => values.set(k, v),
    };
  const row = {
    id: 'x',
    profile: 'p',
    updated_at: 10,
    activity_at: 10,
    running: false,
    unread: 0,
    delegations: [],
  };
  const ctx = { storage, rest: async () => ({ conversations: [row] }) };
  assert.equal(!!(await h.fetchActivity(ctx)).conversations[0].unread, false);
  row.activity_at = 11;
  assert.equal(!!(await h.fetchActivity(ctx)).conversations[0].unread, true);
  h.consult(storage, { ...row, connection: 'vm' });
  assert.equal((await h.fetchActivity(ctx)).conversations[0].unread, false);
  row.activity_at = 12;
  assert.equal((await h.fetchActivity(ctx)).conversations[0].unread, true);
  assert.equal(
    (await h.fetchActivity({ ...ctx, storage: { get: storage.get, set: storage.set } }))
      .conversations[0].unread,
    true,
  );
  globalThis.activityHost.state.connectionId.get = () => 'other';
  try {
    assert.equal((await h.fetchActivity(ctx)).conversations[0].unread, false);
  } finally {
    globalThis.activityHost.state.connectionId.get = () => 'vm';
  }
  h.consult(storage, { ...row, connection: 'vm' }, true);
  assert.equal((await h.fetchActivity(ctx)).conversations[0].unread, true);
  h.consult(storage, { ...row, connection: 'vm' });
  assert.equal((await h.fetchActivity(ctx)).conversations[0].unread, false);
});

test('read state expires only absent entries older than 30 days', async () => {
  const now = 1_800_000_000;
  const cutoff = now - 30 * 86400;
  const key = (id) => JSON.stringify(['vm', 'p', id]);
  const old = { at: cutoff - 1, unread: true };
  let reads = {
    [key('gone')]: old,
    [key('parent')]: old,
    [key('child')]: old,
    [key('recent')]: { at: now - 60 },
    [key('boundary')]: { at: cutoff },
  };
  let writes = 0;
  const storage = {
    get: () => reads,
    set: (_, value) => {
      reads = value;
      writes++;
    },
  };
  const row = { profile: 'p', activity_at: now, delegations: [] };
  const parent = { ...row, id: 'parent', delegations: [{ ...row, id: 'child' }] };
  const fetch = (conversations) =>
    h.fetchActivity({ storage, rest: async () => ({ now, conversations }) });

  await fetch([parent]);
  assert.equal(reads[key('gone')], undefined);
  assert.deepEqual(reads[key('parent')], old);
  assert.deepEqual(reads[key('child')], old);
  assert.equal(reads[key('recent')].at, now - 60);
  assert.equal(reads[key('boundary')].at, cutoff);
  await fetch([parent]);
  assert.equal(writes, 1);
  const result = await fetch([parent, { ...row, id: 'gone' }]);
  assert.equal(result.conversations[1].unread, false);
});

test('returning to a focused chat consults it even if the intervening chat is absent', () => {
  const pane = mount(),
    base = {
      id: 'a',
      profile: 'p',
      connection: 'vm',
      activity_at: 10,
      updated_at: 10,
      state: 'done',
      delegations: [],
    };
  globalThis.activityProfile = 'p';
  globalThis.activityFocused = 'a';
  globalThis.activityRef = {};
  globalThis.activityEffects = [];
  const renderFocus = (rows) => {
    globalThis.activityQuery = {
      data: { conversations: rows, errors: [], failed: [], projects: [], now: 20 },
      refetch() {},
    };
    pane.render();
    globalThis.activityEffects.splice(0)[0]();
  };
  try {
    renderFocus([base]);
    globalThis.activityFocused = 'absent';
    renderFocus([base]);
    globalThis.activityFocused = 'a';
    renderFocus([{ ...base, activity_at: 11 }]);
    assert.equal(pane.values.get('read-state')[JSON.stringify(['vm', 'p', 'a'])].at, 11);
  } finally {
    delete globalThis.activityProfile;
    delete globalThis.activityFocused;
    delete globalThis.activityRef;
    delete globalThis.activityEffects;
    delete globalThis.activityQuery;
  }
});

test('activity request uses active profile and explicit opt-in', async () => {
  let path;
  const data = await h.fetchActivity({
    rest: async (p) => {
      path = p;
      return { conversations: [] };
    },
  });
  assert.equal(path, '/activity');
  await h.fetchActivity(
    {
      rest: async (p) => {
        path = p;
        return { conversations: [] };
      },
    },
    true,
  );
  assert.equal(path, '/activity?profile=default&all_profiles=true');
  assert.deepEqual(data.conversations, []);
  assert.deepEqual(
    await h.fetchActivity({
      rest: async () => {
        throw new Error('404: Not Found');
      },
    }),
    { missing: true },
  );
  await assert.rejects(
    h.fetchActivity({
      rest: async () => {
        throw new Error('500: broken');
      },
    }),
    /500/,
  );
});

test('a 404 names the profile and offers to include all profiles', () => {
  const values = new Map([['view', { status: ['done'] }]]);
  let pane;
  globalThis.document = { createElement: () => ({ remove() {} }), head: { appendChild() {} } };
  const ctx = {
    i18n: { register() {}, t: () => 'Activity' },
    register: (p) => (pane = p),
    onDispose() {},
    storage: {
      get: (k, d) => (values.has(k) ? values.get(k) : d),
      set: (k, v) => values.set(k, v),
    },
  };
  globalThis.activityProfile = 'builder';
  globalThis.activityQuery = { data: { missing: true }, refetch() {} };
  const message = () =>
    pane.render().type({ ctx }).props.children[2].props.children[1].props.children;
  try {
    plugin.register(ctx);
    for (const [locale, text, label] of [
      ['en', /not enabled in the builder profile/, 'Include all profiles'],
      ['fr', /pas activé dans le profil builder/, 'Inclure tous les profils'],
    ]) {
      globalThis.activityT = (k, ...a) => {
        const v = h.bundles[locale][k];
        return typeof v === 'function' ? v(...a) : v;
      };
      assert.match(message()[0], text);
      assert.equal(message()[1].props.children, label);
    }
    delete globalThis.activityT;
    assert.deepEqual(globalThis.activityKey, ['activity-sidebar', 'builder']);
    message()[1].props.onClick();
    assert.equal(values.get('view').allProfiles, true);
    assert.deepEqual(values.get('view').status, ['done']);
    assert.match(message()[0], /not enabled in the default profile/);
    assert.deepEqual(globalThis.activityKey, ['activity-sidebar', 'all']);
    assert.equal(message()[1].props.children, 'Retry');
    globalThis.activityQuery = { data: { conversations: [], errors: [], failed: [], now: 3 } };
    pane
      .render()
      .type({ ctx })
      .props.children[2].props.children[4].props.children[1].props.onClick();
    assert.deepEqual([values.get('view').status, values.get('view').allProfiles], [[], true]);
  } finally {
    delete globalThis.activityT;
    delete globalThis.activityQuery;
    delete globalThis.activityProfile;
  }
});

test('header omits the summary while group count and host background remain', () => {
  let pane, style;
  globalThis.document = {
    createElement: () => ({ remove() {} }),
    head: {
      appendChild: (node) => {
        style = node;
      },
    },
  };
  const ctx = {
    i18n: { register() {}, t: () => 'Activity' },
    register: (p) => (pane = p),
    onDispose() {},
    storage: { get: (_k, d) => d, set() {} },
  };
  globalThis.activityQuery = {
    data: {
      conversations: [
        { id: 'one', profile: 'p', state: 'running', updated_at: 1 },
        { id: 'two', profile: 'p', state: 'running', updated_at: 2 },
      ],
      errors: [],
      failed: [],
      now: 3,
    },
  };
  try {
    plugin.register(ctx);
    const tree = pane.render().type({ ctx });
    const brand = tree.props.children[0].props.children[0];
    assert.equal(brand.props.children.props.children, 'Activity');
    const group = tree.props.children[2].props.children.at(-1)[0];
    const heading = group.props.children[0].props.children[0];
    assert.equal(heading.props.children[0].props.children, 'Working');
    assert.equal(heading.props.children[2].props.children, '2');
    assert.match(tree.props.className, /\bportal-sidebar\b/);
    style = nodes(tree).find((n) => n.type === 'style').props.children;
    assert.doesNotMatch(style.match(/\.activity-sidebar \{[^}]+\}/)[0], /background/);
    assert.doesNotMatch(style, /prefers-reduced-motion/);
  } finally {
    delete globalThis.activityQuery;
  }
});

test('styles belong to the plugin tree without modifying the host head', () => {
  let pane;
  globalThis.document = {
    createElement: () => {
      throw new Error('host DOM accessed');
    },
    head: {
      appendChild: () => {
        throw new Error('host head accessed');
      },
    },
  };
  const ctx = {
    i18n: { register() {}, t: () => 'Activity' },
    register: (p) => (pane = p),
    onDispose() {},
    storage: { get: (_k, d) => d, set() {} },
  };
  plugin.register(ctx);
  const style = nodes(pane.render().type({ ctx })).find((n) => n.type === 'style');
  assert.match(style.props.children, /\.activity-sidebar/);
});

test('filters before absorption and groups and sorts the surviving rows', () => {
  const rows = [
    {
      id: 'p',
      profile: 'a',
      project: 'x',
      state: 'running',
      updated_at: 3,
      created_at: 1,
      tokens: 4,
      delegations: [{ id: 'c', profile: 'a' }],
    },
    { id: 'c', profile: 'a', project: 'y', state: 'done', updated_at: 2, created_at: 4, tokens: 9 },
    {
      id: 'w',
      profile: 'b',
      project: 'y',
      state: 'question',
      updated_at: 1,
      created_at: 2,
      tokens: 1,
    },
  ];
  const v = { ...h.viewValue({}), grouping: 'project', project: ['y'], sort: 'created' };
  const groups = h.viewGroups(rows, v, [{ id: 'y', name: 'Y' }]);
  assert.equal(groups[0].label, 'Y');
  assert.deepEqual(
    groups[0].rows.map((r) => r.id),
    ['w', 'c'],
  );
  assert.deepEqual(
    h.sortRows(rows, 'tokens').map((r) => r.id),
    ['c', 'p', 'w'],
  );
  assert.equal(h.viewValue({ sort: 'created' }).grouping, 'status');
});

test('host tree adopts the new identity once, without overriding later moves', {
  skip: !process.env.HERMES_DESKTOP_SRC,
}, async () => {
  const { stripTypeScriptTypes } = await import('node:module');
  const treeDir = join(process.env.HERMES_DESKTOP_SRC, 'components/pane-shell/tree');
  const modelUrl = stub(stripTypeScriptTypes(await readFile(join(treeDir, 'model.ts'), 'utf8')));
  const model = await import(modelUrl);
  const adoption = stripTypeScriptTypes(
    await readFile(join(treeDir, 'adopt-missing.ts'), 'utf8'),
  ).replace("'./model'", JSON.stringify(modelUrl));
  const { resolveAdoptTarget } = await import(stub(adoption));
  let pane;
  globalThis.document = {
    createElement: () => ({ remove() {} }),
    head: { appendChild() {} },
    documentElement: { style: { removeProperty() {} } },
  };
  plugin.register({
    i18n: { register() {}, t: () => 'Activity' },
    register: (p) => (pane = p),
    onDispose() {},
  });
  const old = 'activity-sidebar:pane',
    id = `${plugin.id}:${pane.id}`;
  let tree = model.split('row', [
    model.split('column', [
      model.group([old], { minimized: true }),
      model.group(['sessions'], { id: 'sessions' }),
    ]),
    model.group(['workspace']),
  ]);
  const adopt = (tree) => {
    if (model.allPaneIds(tree).includes(id)) return tree;
    const target = resolveAdoptTarget(tree, id, (key) => (key === id ? pane.data : undefined));
    return model.insertAtGroup(tree, target.groupId, id, target.pos, target.before, false);
  };
  tree = adopt(tree);
  assert.deepEqual(model.allPaneIds(tree).slice(0, 3), [old, 'sessions', id]);
  assert.notEqual(model.findGroupOfPane(tree, id).minimized, true);
  tree = model.movePane(tree, id, { groupId: 'sessions', pos: 'top' });
  assert.deepEqual(model.allPaneIds(tree).slice(0, 3), [old, id, 'sessions']);
  assert.equal(adopt(tree), tree);
});

test('states use live status, preserving fallback on failure', () => {
  const row = { id: 'x', profile: 'p', running: true };
  assert.equal(h.state(row, { p: { x: 'waiting' } }, { 'p\u0000x': 'approval' }), 'approval');
  assert.equal(h.state(row, { p: { x: 'waiting' } }, { x: 'approval' }), 'question');
  assert.equal(h.state(row, { p: { x: 'working' } }, {}), 'running');
  assert.equal(h.state(row, { p: { x: 'starting' } }, {}), 'running');
  assert.equal(h.state(row, { p: { x: 'idle' } }, {}), 'done');
  assert.equal(h.state(row, {}, {}), 'running');
  assert.equal(h.state({ ...row, running: false }, {}, {}), 'done');
});

test('answer, running, blocked and finished states follow priority', () => {
  const row = { id: 'x', profile: 'p', unread: 1, delegations: [{ state: 'blocked' }] };
  assert.equal(h.state(row, {}, {}), 'blocked');
  assert.equal(h.state({ ...row, running: true }, {}, {}), 'running');
  assert.equal(h.state({ ...row, running: true, question: true }, {}, {}), 'question');
  assert.equal(
    h.state({ ...row, delegations: [{ state: 'waiting' }, { state: 'running' }] }, {}, {}),
    'question',
  );
  assert.equal(h.state({ ...row, delegations: [] }, {}, {}), 'unread');
  assert.equal(h.state({ ...row, unread: 0, delegations: [] }, {}, {}), 'done');
});

test('delegation priority, five-state summary and title emphasis agree', async () => {
  const parent = {
    id: 'p',
    profile: 'p',
    running: false,
    updated_at: 3,
    delegations: [
      { kind: 'card', state: 'waiting', question: true, updated_at: 5 },
      { kind: 'subagent', state: 'running', question: true, updated_at: 4 },
      { kind: 'card', state: 'running', updated_at: 3.5 },
      { kind: 'card', state: 'blocked', updated_at: 3 },
      { kind: 'subagent', state: 'done', unread: 1, updated_at: 2 },
      { kind: 'subagent', state: 'done', updated_at: 1 },
    ],
  };
  const [row] = (await h.fetchActivity({ rest: async () => ({ conversations: [parent] }) }))
    .conversations;
  assert.equal(row.state, 'question');
  assert.deepEqual(
    row.delegations.map((d) => d.state),
    ['waiting', 'question', 'running', 'blocked', 'unread', 'done'],
  );
  const tree = render({ ...row, id: 'one', profile: 'writing' });
  assert.match(
    text(byClass(tree, 'more')[0]),
    /2 waiting for you.*1 working.*1 blocked.*1 finished, unread.*1 finished, read/,
  );
  for (const [state, unread, cls] of [
    ['running', 0, ''],
    ['blocked', 0, ''],
    ['done', 0, 'activity-read-title'],
    ['running', 1, 'activity-unread-title'],
  ]) {
    const title = byClass(render({ state, unread }), 'portal-session-title')[0].props.className;
    assert.equal(title.includes('activity-read-title'), cls === 'activity-read-title');
    assert.equal(title.includes('activity-unread-title'), cls === 'activity-unread-title');
  }
  assert.equal(
    h.viewGroups([{ id: 'x', profile: 'p', state: 'done', updated_at: 1 }], h.viewValue({}))[0]
      .label,
    'Finished, read',
  );
  delete globalThis.activityQuery;
});

test('unfinished Kanban cards have a pending count and a neutral icon', () => {
  const card = (state) => ({ kind: 'card', card: state, state, updated_at: 1 });
  const summary = (...states) =>
    text(byClass(render({ delegations: states.map(card) }), 'more')[0]).trim();
  const icon = (state) => {
    const entry = nodes(render()).find((n) => n.type?.name === 'Entry');
    const row = entry.type({ ...entry.props, row: card(state), delegation: true });
    return byClass(row, 'activity-state')[0].props.children.props.name;
  };
  const pending = ['todo', 'ready', 'review', 'scheduled', 'triage'];
  try {
    for (const state of pending) {
      assert.equal(summary(state), '1 delegation · 1 pending', state);
      assert.equal(icon(state), 'circle-outline', state);
    }
    assert.equal(summary(...pending, 'done'), '6 delegations · 5 pending · 1 finished, read');
    assert.equal(icon('done'), 'check');
    globalThis.activityT = (k, ...a) => {
      const v = h.bundles.fr[k];
      return typeof v === 'function' ? v(...a) : v;
    };
    assert.equal(summary('review'), '1 délégation · 1 en attente');
    assert.equal(summary('todo', 'ready', 'done'), '3 délégations · 2 en attente · 1 finie, lue');
  } finally {
    delete globalThis.activityT;
    delete globalThis.activityQuery;
  }
});

test('idle conversations stay working while a delegation runs, with waiting taking priority', async () => {
  const parent = {
    id: 'parent',
    profile: 'p',
    running: true,
    updated_at: 3,
    delegations: [{ kind: 'card', card: 'job', state: 'running', updated_at: 2 }],
  };
  const other = { id: 'other', profile: 'p', running: false, updated_at: 4, delegations: [] };
  let status = 'idle';
  globalThis.activityHost.request = async (method) =>
    method === 'session.active_list'
      ? { sessions: [{ id: 'parent', status }] }
      : { approvals: [{}] };
  const fetch = () => h.fetchActivity({ rest: async () => ({ conversations: [parent, other] }) });
  let rows = (await fetch()).conversations;
  assert.equal(rows[0].state, 'running');
  let groups = h.viewGroups(rows, h.viewValue({}));
  assert.deepEqual(
    groups.map((g) => [g.id, g.rows.map((r) => r.id)]),
    [
      ['status:running', ['parent']],
      ['status:done', ['other']],
    ],
  );
  status = 'waiting';
  rows = (await fetch()).conversations;
  assert.equal(rows[0].state, 'approval');
  assert.equal(h.group(rows).waiting.length, 1);
  status = 'idle';
  parent.delegations[0].state = 'done';
  rows = (await fetch()).conversations;
  groups = h.viewGroups(rows, h.viewValue({}));
  assert.deepEqual(
    groups.map((g) => [g.id, g.rows.map((r) => r.id)]),
    [['status:done', ['other', 'parent']]],
  );
  parent.running = false;
  parent.delegations[0].state = 'running';
  assert.equal((await fetch()).conversations[0].state, 'running');
});

test('group order and nesting protect waiting, live and cyclic rows', () => {
  const r = (id, state, delegations = [], updated_at = 1) => ({
    id,
    profile: 'p',
    state,
    delegations,
    updated_at,
  });
  const d = (id) => ({ id, profile: 'p' });
  const rows = [
    r('finished', 'done', [d('live')]),
    r('live', 'running'),
    r('parent', 'running', [d('child'), d('waiting')], 3),
    r('child', 'done'),
    r('waiting', 'question'),
    r('a', 'running', [d('b')]),
    r('b', 'running', [d('a')]),
  ];
  const groups = h.group(rows);
  assert.deepEqual(
    groups.waiting.map((x) => x.id),
    ['waiting'],
  );
  assert.deepEqual(
    groups.running.map((x) => x.id),
    ['parent', 'live', 'a', 'b'],
  );
  assert.deepEqual(
    groups.done.map((x) => x.id),
    ['finished'],
  );
  assert.deepEqual(
    groups.running[0].delegations.map((x) => x.id),
    ['child'],
  );
});

test('usage and model formatting', () => {
  assert.equal(h.model('provider/claude-sonnet-5-6[1m]'), 'sonnet-5-6');
  assert.equal(h.model(null), 'Unknown model');
  assert.equal(h.usage({ calls: 1, tokens: 0 }), '1 turn · Tokens not measured');
  assert.equal(h.usage({ calls: null, tokens: null }), 'Turns not measured · Tokens not measured');
  assert.match(h.usage({ calls: 12, tokens: 410000 }), /12 turns · 410\s*K tokens/);
});

test('locale bundles format numbers and durations and saved scope is explicit', () => {
  for (const locale of ['en', 'fr']) {
    const t = (k, ...args) =>
      typeof h.bundles[locale][k] === 'function'
        ? h.bundles[locale][k](...args)
        : h.bundles[locale][k];
    assert.equal(h.age(0, 120, t), locale === 'en' ? '2 min ago' : 'il y a 2 min');
    assert.match(h.usage({ calls: 1, tokens: 1500 }, t), locale === 'en' ? /1\.5K/ : /1,5\s*k/);
  }
  assert.equal(h.bundles.fr.blockedCount('1', 1), '1 bloquée');
  assert.equal(h.bundles.fr.blockedCount('2', 2), '2 bloquées');
  assert.equal(h.bundles.fr.unreadCount('1', 1), '1 finie, non lue');
  assert.equal(h.bundles.fr.unreadCount('2', 2), '2 finies, non lues');
  assert.equal(h.bundles.fr.readCount('1', 1), '1 finie, lue');
  assert.equal(h.bundles.fr.readCount('2', 2), '2 finies, lues');
  assert.equal(h.bundles.en.blockedCount('1', 1), '1 blocked');
  assert.equal(h.viewValue({ allProfiles: true }).allProfiles, true);
  assert.equal(h.viewValue({ allProfiles: 'true' }).allProfiles, false);
});

const shop = { id: 's', name: 'Shop', primary_path: '/w/shop' };
const rows = [
  {
    id: 'one',
    profile: 'writing',
    project: 's',
    title: 'One',
    model: 'm',
    calls: 1,
    tokens: 5,
    state: 'running',
    updated_at: 2,
    delegations: [
      {
        id: 'sub',
        kind: 'subagent',
        title: 'Sub',
        model: 'm',
        calls: 1,
        tokens: 5,
        state: 'done',
        updated_at: 1,
      },
    ],
  },
  { id: 'two', profile: 'default', project: null, title: 'Two', state: 'done', updated_at: 1 },
];
const loaded = { data: { conversations: rows, projects: [shop], errors: [], failed: [], now: 3 } };

for (const [field, currentId, currentLabel] of [
  ['project', 's', 'Shop'],
  ['profile', 'writing', 'writing'],
]) {
  test(`a missing saved ${field} can be unticked while keeping other selections`, () => {
    globalThis.activityQuery = loaded;
    try {
      const saved = h.viewValue({
        project: ['old-project'],
        profile: ['old-profile'],
        status: ['running'],
        grouping: 'project',
        sort: 'created',
        show: { status: false, model: true },
      });
      const missing = saved[field][0];
      const pane = mount(saved);
      const submenu = () =>
        nodes(pane.render()).find(
          (n) =>
            n.type?.name === 'ContextMenuSub' && text(n.props.children[0]) === h.bundles.en[field],
        );
      const current = item(submenu(), currentLabel);
      assert.equal(current?.props.checked, false);
      current.props.onSelect({ preventDefault() {} });
      assert.deepEqual(pane.values.get('view'), { ...saved, [field]: [missing, currentId] });

      const menu = submenu();
      const vanished = item(menu, missing);
      assert.equal(vanished?.props.checked, true, `${missing} should still be ticked`);
      assert.equal(item(menu, currentLabel)?.props.checked, true);
      vanished.props.onSelect({ preventDefault() {} });
      assert.deepEqual(pane.values.get('view'), { ...saved, [field]: [currentId] });
    } finally {
      delete globalThis.activityQuery;
    }
  });
}

// A Hermes host with two servers that both have a "writing" profile.
function fakeHost(answer = () => ({})) {
  const calls = [];
  Object.assign(globalThis.activityHost, {
    openSession: async (id, options) => {
      calls.push(['open', id, options]);
    },
    notifyError: (e, label) => calls.push(['error', e.message, label]),
    notify: (n) => calls.push(['toast', n]),
    sessions: { setColor: (id, color) => calls.push(['color', id, color]) },
    profileRoutes: async () => [
      { connectionId: 'mac', targetProfile: 'writing' },
      { connectionId: 'vm', targetProfile: 'default' },
      { connectionId: 'vm', targetProfile: 'writing' },
    ],
    requestProfile: async (route, method, params) => {
      calls.push([
        method,
        route.connectionId ? `${route.connectionId}/${route.targetProfile}` : route,
        params,
      ]);
      return answer(method, params);
    },
  });
  return calls;
}
const thread = {
  id: 'one',
  profile: 'writing',
  connection: 'vm',
  project: 's',
  project_id: 's',
  title: 'One',
  pinned: 0,
  unread: 0,
  revision: 7,
  generation: 2,
  state: 'done',
  updated_at: 2,
  delegations: [],
};
const render = (row = {}) => {
  globalThis.activityQuery = {
    data: { ...loaded.data, conversations: [{ ...thread, ...row }] },
    refetch() {},
  };
  return mount({ open: { 'status:done': true } }).render();
};
const settle = () => new Promise((r) => setTimeout(r));

test('a click opens like the original sidebar', async () => {
  const calls = fakeHost();
  try {
    const click = byClass(render(), 'portal-session-row')[0].props.onClick;
    for (const e of [{}, { metaKey: true }, { ctrlKey: true }, { metaKey: true, shiftKey: true }])
      await click(e);
    assert.deepEqual(
      calls.splice(0),
      ['sidebar', 'tab', 'tab', 'window'].map((intent) => [
        'open',
        'one',
        { profile: 'writing', intent },
      ]),
    );
    globalThis.activityHost.openSession = async () => {
      throw new Error('offline');
    };
    await click({});
    assert.deepEqual(calls, [['error', 'offline', h.bundles.en.openError]]);
  } finally {
    delete globalThis.activityQuery;
  }
});

test('opening an unread conversation marks it read', async () => {
  const calls = fakeHost(),
    acks = [];
  globalThis.activityAck = (...args) => acks.push(args);
  try {
    await byClass(render({ unread: 1 }), 'portal-session-row')[0].props.onClick({});
    assert.deepEqual(
      calls.map((c) => c[0]),
      ['open', 'session.mutate'],
    );
    assert.deepEqual(calls[1][2].payload, { unread: false });
    assert.deepEqual(acks, [['one', 'writing', 'vm']]);
  } finally {
    delete globalThis.activityAck;
    delete globalThis.activityQuery;
  }
});

test('the thread menu has the entries of the original one, in its order', () => {
  fakeHost();
  globalThis.activitySide = {
    'activity-sidebar-projects': {
      data: {
        projects: [shop, { id: 'z', name: 'Zoo' }, { id: 'old', name: 'Old', archived: true }],
      },
    },
  };
  const entries = (tree) =>
    nodes(
      nodes(byClass(tree, 'portal-session-item')[0]).find(
        (n) => n.type?.name === 'ContextMenuContent',
      ),
    ).flatMap((n) =>
      n.type?.name === 'ContextMenuSeparator'
        ? ['--']
        : n.type?.name === 'CopyButton'
          ? [n.props.label]
          : ['ContextMenuItem', 'ContextMenuSubTrigger'].includes(n.type?.name)
            ? [text(n)]
            : [],
    );
  try {
    assert.deepEqual(entries(render()), [
      'openInNewTab',
      'newWindow',
      '--',
      'rename',
      'pin',
      'markUnread',
      'menuAppearance',
      'copyId',
      '--',
      'branchFrom',
      'export',
      'moveToProject',
      'Shop',
      'Zoo',
      'Remove from project',
      '--',
      'archive',
      'delete',
    ]);
    assert.deepEqual(entries(render({ pinned: 1, unread: 1 })).slice(4, 6), ['unpin', 'markRead']);
    assert.ok(
      !entries(render({ project: null, project_id: null })).includes('Remove from project'),
    );
    assert.equal(item(render(), 'delete').props.variant, 'destructive');
    globalThis.activityFocused = 'one';
    assert.equal(
      nodes(render()).find((n) => n.props?.['aria-label'] === 'openInNewTabAlreadyOpen').props
        .disabled,
      true,
    );
  } finally {
    delete globalThis.activityQuery;
    delete globalThis.activitySide;
    delete globalThis.activityFocused;
  }
});

test('each entry changes the thread on the server and profile that own it', async () => {
  const calls = fakeHost(),
    acks = [];
  globalThis.activityAck = (...a) => acks.push(a);
  globalThis.activitySide = {
    'activity-sidebar-projects': { data: { projects: [shop, { id: 'z', name: 'Zoo' }] } },
  };
  const press = async (label, row) => {
    item(byClass(render(row), 'portal-session-item'), label).props.onSelect();
    await settle();
    await settle();
    return calls.splice(0);
  };
  const sent = (c) =>
    c
      .filter((x) => x[0] === 'session.mutate')
      .map(([, to, { operation, payload, ...p }]) => {
        assert.ok(p.request_id);
        assert.deepEqual(
          [p.session_id, p.profile, p.expected_revision, p.expected_generation],
          ['one', 'writing', 7, 2],
        );
        return [to, operation, payload];
      });
  try {
    assert.deepEqual(sent(await press('pin')), [['vm/writing', 'sidebar', { pinned: true }]]);
    assert.deepEqual(sent(await press('unpin', { pinned: 1 })), [
      ['vm/writing', 'sidebar', { pinned: false }],
    ]);
    assert.deepEqual(sent(await press('markUnread')), [
      ['vm/writing', 'sidebar', { unread: true }],
    ]);
    assert.deepEqual(acks, []);
    assert.deepEqual(sent(await press('markRead', { unread: 1 })), [
      ['vm/writing', 'sidebar', { unread: false }],
    ]);
    assert.deepEqual(acks, [['one', 'writing', 'vm']]);
    const closed = [],
      tab = (id) => ({
        dataset: { paneTabId: `session-tile:${id}` },
        querySelector: () => ({ click: () => closed.push(id) }),
      });
    globalThis.location = { hash: '#/one?profile=writing' };
    globalThis.activityHost.navigate = (path) => closed.push(path);
    item(byClass(render(), 'portal-session-item'), 'archive').props.onSelect();
    globalThis.document.querySelectorAll = () => [tab('two'), tab('one')];
    await settle();
    await settle();
    const archived = calls.splice(0);
    assert.deepEqual(closed, []);
    assert.deepEqual(
      archived.map((c) => c[0]),
      ['session.mutate', 'toast'],
    );
    assert.deepEqual(sent(archived), [
      ['vm/writing', 'sidebar', { archived: true, pinned: false }],
    ]);
    archived.find((c) => c[0] === 'toast')[1].action.onClick();
    await settle();
    assert.deepEqual(sent(calls.splice(0)), [['vm/writing', 'sidebar', { archived: false }]]);
    for (const [row, before] of [
      [{}, { state: 'assigned', project_id: 's' }],
      [{ project_id: null }, { state: 'auto' }],
      [{ project: null, project_id: '' }, { state: 'detached' }],
    ]) {
      const moved = await press('Zoo', row);
      assert.deepEqual(sent(moved), [
        ['vm/writing', 'sidebar', { project_membership: { state: 'assigned', project_id: 'z' } }],
      ]);
      moved.find((c) => c[0] === 'toast')[1].action.onClick();
      await settle();
      assert.deepEqual(sent(calls.splice(0)), [
        ['vm/writing', 'sidebar', { project_membership: before }],
      ]);
    }
    assert.deepEqual(await press('Shop'), []);
    nodes(render())
      .find((n) => n.type?.name === 'ColorSwatches')
      .props.onChange('red');
    assert.deepEqual(calls.splice(0), [['color', 'one', 'red']]);
    // Delete and Rename only open a dialog.
    assert.deepEqual([await press('delete'), globalThis.activityState.kind], [[], 'delete']);
    assert.deepEqual([await press('rename'), globalThis.activityState.kind], [[], 'rename']);
  } finally {
    delete globalThis.activityQuery;
    delete globalThis.activitySide;
    delete globalThis.activityAck;
  }
});

test('archive and delete leave tabs untouched and colors are never guessed', async () => {
  const calls = fakeHost(),
    touched = [];
  globalThis.location = { hash: '#/one?profile=writing' };
  globalThis.activityHost.navigate = (path) => touched.push(path);
  globalThis.localStorage = {
    getItem: () => {
      touched.push('storage');
      return '{"one":"red"}';
    },
  };
  try {
    let tree = render();
    const swatches = nodes(tree).find((n) => n.type?.name === 'ColorSwatches');
    assert.equal(swatches.props.value, null);
    swatches.props.onChange('red');
    swatches.props.onChange(null);
    assert.deepEqual(calls.splice(0), [
      ['color', 'one', 'red'],
      ['color', 'one', null],
    ]);
    item(byClass(tree, 'portal-session-item'), 'archive').props.onSelect();
    globalThis.document.querySelectorAll = () => {
      touched.push('host DOM');
      return [];
    };
    await settle();
    await settle();
    assert.equal(calls[0][2].payload.archived, true);
    assert.deepEqual(touched, []);
    tree = render();
    item(byClass(tree, 'portal-session-item'), 'delete').props.onSelect();
    globalThis.activityDialog = globalThis.activityState;
    tree = render();
    const dialog = nodes(tree).find((n) => n.type?.name === 'Delete');
    await dialog.type(dialog.props).props.onConfirm();
    assert.equal(calls.filter((c) => c[0] === 'session.mutate').at(-1)[2].operation, 'delete');
    assert.deepEqual(touched, []);
  } finally {
    delete globalThis.activityDialog;
    delete globalThis.localStorage;
    delete globalThis.activityQuery;
  }
});

test('release versions agree', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const version = (await read('../plugin.yaml')).match(/^version:\s*(\S+)$/m)?.[1];
  assert.ok(version, 'plugin.yaml has a version');
  const manifest = JSON.parse(await read('../dashboard/manifest.json'));
  assert.equal(manifest.version, version);
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(await read('../README.md'), new RegExp(`badge/version-${escaped}-`));
  assert.match(await read('../docs/details.md'), new RegExp(`"version":"${escaped}"`));
});

test('a change made elsewhere is retried once, any other refusal is reported', async () => {
  let refusals = 1;
  const refuse = (data) => Object.assign(new Error('refused'), { data });
  const calls = fakeHost((_, p) => {
    if (refusals-- > 0)
      throw refuse({ revision: p.expected_revision + 1, execution_generation: 3 });
    return {};
  });
  await h.change(thread, 'sidebar', { title: 'New' });
  assert.deepEqual(
    calls.map((c) => [c[2].expected_revision, c[2].expected_generation]),
    [
      [7, 2],
      [8, 3],
    ],
  );
  assert.notEqual(calls[0][2].request_id, calls[1][2].request_id);
  refusals = 2;
  calls.length = 0;
  await assert.rejects(h.change(thread, 'delete', {}), /refused/);
  assert.equal(calls.length, 2);
  fakeHost(() => {
    throw refuse({ reason: 'busy' });
  });
  await assert.rejects(h.change(thread, 'delete', {}), /refused/);
});

test('a chat is created in the target profile, and in the project only when that profile has it', async () => {
  const calls = [];
  Object.assign(globalThis.activityHost, {
    newChat: async (p) => calls.push(['newChat', p]),
    openSession: async (id, o) => calls.push(['open', id, o.profile]),
    request: async (method, params) => {
      calls.push([method, params]);
      return method === 'projects.list'
        ? { projects: [shop, { id: 'old', name: 'Old', archived: true }] }
        : { stored_session_id: 'new' };
    },
  });
  assert.equal(await h.createChat({ project: '', profile: 'writing' }), null);
  assert.deepEqual(calls.splice(0), [['newChat', 'writing']]);
  assert.equal(await h.createChat({ project: 's', profile: 'writing' }, 'Shop'), 'new');
  assert.deepEqual(calls.splice(0), [
    ['projects.list', { profile: 'writing' }],
    ['session.create', { profile: 'writing', project_id: 's', cwd: '/w/shop', cwd_explicit: true }],
    ['open', 'new', 'writing'],
  ]);
  for (const project of ['absent', 'old'])
    await assert.rejects(
      h.createChat({ project, profile: 'writing' }, 'Old'),
      /Old is not available in the writing profile/,
    );
  assert.ok(calls.every((c) => c[0] === 'projects.list'));
});

test('the new chat line follows the open chat and groups other than status get a +', async () => {
  const calls = [],
    line = (tree) => text(byClass(tree, 'portal-new-session-main')),
    plus = (tree) => byClass(tree, 'portal-section-action');
  Object.assign(globalThis.activityHost, {
    newChat: async (p) => calls.push(p),
    request: async () => {
      throw new Error('offline');
    },
    notifyError: (e, m) => calls.push([e.message, m]),
  });
  globalThis.activityQuery = loaded;
  try {
    globalThis.activityProfile = 'writing';
    globalThis.activityFocused = 'one';
    const byStatus = mount().render();
    assert.equal(line(byStatus), 'New chatShop · writing');
    assert.equal(plus(byStatus).length, 0);
    assert.deepEqual(
      plus(mount({ grouping: 'project' }).render()).map((b) => b.props['aria-label']),
      ['New chat in Shop · writing', 'New chat in No project · default'],
    );
    assert.deepEqual(
      plus(mount({ grouping: 'profile' }).render()).map((b) => b.props['aria-label']),
      ['New chat in Shop · writing', 'New chat in Shop · default'],
    );
    await byClass(byStatus, 'portal-new-session-main')[0].props.onClick();
    assert.deepEqual(calls.splice(0), [['offline', 'Could not create the chat.']]);
    globalThis.activityFocused = 'older';
    globalThis.activitySide = { 'activity-sidebar-chat': { isLoading: true } };
    assert.equal(line(mount().render()), 'New chat');
    globalThis.activitySide = {
      'activity-sidebar-chat': { data: { project: { id: 'z', name: 'Zoo' } } },
    };
    assert.equal(line(mount().render()), 'New chatZoo · writing');
    globalThis.activityProfile = 'default';
    globalThis.activityFocused = null;
    const none = mount().render();
    assert.equal(line(none), 'New chatNo project · default');
    await byClass(none, 'portal-new-session-main')[0].props.onClick();
    assert.deepEqual(calls, ['default']);
  } finally {
    delete globalThis.activityQuery;
    delete globalThis.activityProfile;
    delete globalThis.activityFocused;
    delete globalThis.activitySide;
  }
});

test('each detail line hides on its own, everywhere, and reset brings both back', () => {
  globalThis.activityQuery = loaded;
  try {
    for (const status of [true, false])
      for (const model of [true, false]) {
        const pane = mount({ show: { status, model }, open: { 'status:done': true } }),
          tree = pane.render(),
          all = nodes(tree);
        const metas = all.filter(
          (n) => n.props?.className === 'meta' && / · (Just now|\d)/.test(text(n)),
        );
        assert.equal(metas.length, status ? 2 : 0);
        assert.equal(byClass(tree, 'metrics').length, model ? 2 : 0);
        assert.deepEqual(
          byClass(tree, 'activity-state').map((n) => n.props['aria-label']),
          ['Working', 'Finished, read'],
        );
        const reset = item(tree, 'Reset');
        assert.equal(!!reset, !(status && model));
        reset?.props.onSelect();
        assert.deepEqual(pane.values.get('view').show, { status: true, model: true });
      }
    const pane = mount();
    item(pane.render(), 'Model and tokens').props.onSelect({ preventDefault() {} });
    assert.deepEqual(pane.values.get('view').show, { status: true, model: false });
  } finally {
    delete globalThis.activityQuery;
  }
});
