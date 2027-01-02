import {
  host,
  useI18n,
  usePluginI18n,
  useQuery,
  useValue,
  ackStoredSessionId,
  isSubmitEnter,
  randomUuid,
  PROFILE_SWATCHES,
  ColorSwatches,
  ConfirmDialog,
  CopyButton,
  RowButton,
  SidebarRowLead,
  Codicon,
  Tip,
  Skeleton,
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubTrigger,
  ContextMenuSubContent,
  ContextMenuCheckboxItem,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Input,
  Button,
} from '@hermes/plugin-sdk';
import { useEffect, useRef, useState } from 'react';
import { jsx, jsxs } from 'react/jsx-runtime';

const bundles = {
  en: {
    locale: 'en-US',
    activity: 'Activity',
    unknownModel: 'Unknown model',
    turnsMissing: 'Turns not measured',
    tokensMissing: 'Tokens not measured',
    turnCount: (n, c) => `${n} ${c === 1 ? 'turn' : 'turns'}`,
    justNow: 'Just now',
    minutesAgo: (n) => `${n} min ago`,
    hoursAgo: (n) => `${n} h ago`,
    waitingCount: (n) => `${n} waiting for you`,
    workingCount: (n) => `${n} working`,
    nothingRunning: 'Nothing in progress',
    groupWaiting: 'Waiting for you',
    groupRunning: 'Working',
    groupDone: 'Recently finished',
    noProject: 'No project',
    untitled: 'Untitled conversation',
    subagent: 'subagent',
    model: 'Model',
    notMeasured: 'Not measured',
    turnsTooltip: 'Turns (model calls)',
    delegations: (n, c) => `${n} ${c === 1 ? 'delegation' : 'delegations'}`,
    openError: 'Could not open this conversation.',
    filters: 'Filters',
    grouping: 'Group by',
    status: 'Status',
    project: 'Project',
    profile: 'Profile',
    sort: 'Sort',
    updated: 'Updated',
    created: 'Created',
    done: 'Finished',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    reset: 'Reset',
    allProfiles: 'Include all profiles',
    updateError: 'Update failed · ',
    notLoaded: (p) => `Activity is not enabled in the ${p} profile. `,
    readError: 'Could not read activity. ',
    retry: 'Retry',
    incomplete: (x) => `Incomplete read: ${x}`,
    statusError: (x) => `Could not determine which conversations are waiting (${x}).`,
    noFiltered: 'No conversations match these filters. ',
    noRecent: 'No conversations in the past 24 hours.',
    showNext: 'Show next',
    showMore: (n) => `Show ${n} more`,
    state_question: 'asks you a question',
    state_approval: 'awaits your approval',
    state_running: 'working',
    state_done: 'finished',
    state_waiting: 'waiting for you',
    state_blocked: 'blocked',
    state_review: 'in review',
    state_ready: 'to do',
    state_todo: 'to do',
    state_scheduled: 'scheduled',
    state_triage: 'to triage',
    cardDone: 'finished',
    newChat: 'New chat',
    newChatIn: (p, a) => `New chat in ${p} · ${a}`,
    chooseTarget: 'Choose project and profile',
    createError: 'Could not create the chat.',
    projectMissing: (p, a) =>
      `${p} is not available in the ${a} profile. Choose another project or profile.`,
    show: 'Show',
    statusLine: 'Status and time',
    modelLine: 'Model and tokens',
  },
  fr: {
    locale: 'fr-FR',
    activity: 'Activité',
    unknownModel: 'modèle inconnu',
    turnsMissing: 'tours non mesurés',
    tokensMissing: 'tokens non mesurés',
    turnCount: (n, c) => `${n} ${c === 1 ? 'tour' : 'tours'}`,
    justNow: 'à l’instant',
    minutesAgo: (n) => `il y a ${n} min`,
    hoursAgo: (n) => `il y a ${n} h`,
    waitingCount: (n) => `${n} à toi`,
    workingCount: (n) => `${n} au travail`,
    nothingRunning: 'rien en cours',
    groupWaiting: 'T’attend',
    groupRunning: 'Au travail',
    groupDone: 'Terminé récemment',
    noProject: 'Sans projet',
    untitled: 'Discussion sans titre',
    subagent: 'sous-agent',
    model: 'Modèle',
    notMeasured: 'non mesuré',
    turnsTooltip: 'Tours (appels au modèle)',
    delegations: (n, c) => `${n} délégation${c === 1 ? '' : 's'}`,
    openError: 'Impossible d’ouvrir cette conversation.',
    filters: 'Filtres',
    grouping: 'Regroupement',
    status: 'Statut',
    project: 'Projet',
    profile: 'Profil',
    sort: 'Tri',
    updated: 'Mis à jour',
    created: 'Créé',
    done: 'Terminé',
    expandAll: 'Tout déplier',
    collapseAll: 'Tout replier',
    reset: 'Réinitialiser',
    allProfiles: 'Inclure tous les profils',
    updateError: 'Mise à jour impossible · ',
    notLoaded: (p) => `Activité n’est pas activé dans le profil ${p}. `,
    readError: 'Impossible de lire l’activité. ',
    retry: 'Réessayer',
    incomplete: (x) => `Lecture incomplète : ${x}`,
    statusError: (x) => `Impossible de savoir quelles conversations t’attendent (${x}).`,
    noFiltered: 'Aucune conversation avec ces filtres. ',
    noRecent: 'Aucune conversation depuis 24 heures.',
    showNext: 'Afficher les suivantes',
    showMore: (n) => `Afficher ${n} de plus`,
    state_question: 'te pose une question',
    state_approval: 'attend ton approbation',
    state_running: 'au travail',
    state_done: 'terminé',
    state_waiting: 'à toi',
    state_blocked: 'bloquée',
    state_review: 'en relecture',
    state_ready: 'à faire',
    state_todo: 'à faire',
    state_scheduled: 'mise de côté',
    state_triage: 'à trier',
    cardDone: 'terminée',
    newChat: 'Nouvelle conversation',
    newChatIn: (p, a) => `Nouvelle conversation dans ${p} · ${a}`,
    chooseTarget: 'Choisir le projet et le profil',
    createError: 'Impossible de créer la conversation.',
    projectMissing: (p, a) =>
      `${p} n’est pas disponible dans le profil ${a}. Choisis un autre projet ou un autre profil.`,
    show: 'Afficher',
    statusLine: 'Statut et ancienneté',
    modelLine: 'Modèle et tokens',
  },
};
const english = (key, ...args) =>
  typeof bundles.en[key] === 'function' ? bundles.en[key](...args) : bundles.en[key] || key;
// The thread menu speaks through Hermes' own translations; these are the labels Hermes only has in English.
Object.assign(bundles.en, {
  projectsOf: (p) => `${p} projects`,
  removeProject: 'Remove from project',
  removedProject: 'Removed from project.',
});
Object.assign(bundles.fr, {
  projectsOf: (p) => `Projets de ${p}`,
  removeProject: 'Retirer du projet',
  removedProject: 'Retirée du projet.',
});
Object.assign(bundles.en, {
  groupBlocked: 'Blocked',
  groupUnread: 'Finished, unread',
  groupDone: 'Finished, read',
  state_unread: 'finished, unread',
  state_done: 'finished, read',
  blockedCount: (n) => `${n} blocked`,
  pendingCount: (n) => `${n} pending`,
  unreadCount: (n) => `${n} finished, unread`,
  readCount: (n) => `${n} finished, read`,
});
Object.assign(bundles.fr, {
  groupBlocked: 'Bloquées',
  groupUnread: 'Finies, non lues',
  groupDone: 'Finies, lues',
  state_unread: 'finie, non lue',
  state_done: 'finie, lue',
  blockedCount: (n, c) => `${n} bloquée${c === 1 ? '' : 's'}`,
  pendingCount: (n) => `${n} en attente`,
  unreadCount: (n, c) => `${n} finie${c === 1 ? '' : 's'}, non lue${c === 1 ? '' : 's'}`,
  readCount: (n, c) => `${n} finie${c === 1 ? '' : 's'}, lue${c === 1 ? '' : 's'}`,
});

const ID = 'activity-sidebar';
const num = (t) =>
  new Intl.NumberFormat(t('locale'), { notation: 'compact', maximumFractionDigits: 1 });
const key = (r) => `${r.profile}\u0000${r.id}`;
const waiting = (s) => s === 'question' || s === 'approval';
function state(row, active, approvals) {
  const live = active[row.profile]?.[row.id];
  if (live === 'waiting') return approvals[key(row)] || 'question';
  if (
    row.question ||
    row.delegations?.some((d) => d.question || d.state === 'waiting' || waiting(d.state))
  )
    return 'question';
  if (row.delegations?.some((d) => d.state === 'running')) return 'running';
  if (live === 'working' || live === 'starting') return 'running';
  if (live !== 'idle' && row.running) return 'running';
  if (row.delegations?.some((d) => d.state === 'blocked')) return 'blocked';
  return row.unread ? 'unread' : 'done';
}
function group(rows) {
  const byKey = new Map(rows.map((r) => [key(r), r]));
  const edges = new Map(
    rows.map((r) => [
      key(r),
      (r.delegations || []).filter((d) => d.id && byKey.has(key(d))).map(key),
    ]),
  );
  const reaches = (from, target, seen = new Set()) => {
    if (from === target) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (edges.get(from) || []).some((next) => reaches(next, target, seen));
  };
  const parentOf = new Map();
  for (const parent of rows)
    for (const childKey of edges.get(key(parent))) {
      const child = byKey.get(childKey);
      if (
        !waiting(child.state) &&
        (child.state === 'done' || parent.state !== 'done') &&
        !reaches(childKey, key(parent)) &&
        !parentOf.has(childKey)
      )
        parentOf.set(childKey, key(parent));
    }
  // Only a top-level parent can absorb a row.
  const candidates = new Map(parentOf);
  for (const [child, parent] of candidates) if (candidates.has(parent)) parentOf.delete(child);
  const top = rows
    .filter((r) => !parentOf.has(key(r)))
    .map((r) => ({
      ...r,
      delegations: (r.delegations || []).filter(
        (d) => !d.id || !byKey.has(key(d)) || parentOf.get(key(d)) === key(r),
      ),
    }));
  const sorted = (predicate) => top.filter(predicate).sort((a, b) => b.updated_at - a.updated_at);
  return {
    waiting: sorted((r) => waiting(r.state)),
    running: sorted((r) => r.state === 'running'),
    blocked: sorted((r) => r.state === 'blocked'),
    unread: sorted((r) => r.state === 'unread'),
    done: sorted((r) => r.state === 'done'),
  };
}
const model = (value, t = english) =>
  value
    ? value
        .split('/')
        .pop()
        .replace(/^claude-/, '')
        .replace(/\[[^\]]*\]$/, '')
    : t('unknownModel');
const usage = (r, t = english) =>
  `${r.calls == null ? t('turnsMissing') : t('turnCount', num(t).format(r.calls), r.calls)} · ${r.tokens == null || (r.calls > 0 && !r.tokens) ? t('tokensMissing') : `${num(t).format(r.tokens)} tokens`}`;
function age(t, now, tr) {
  const minutes = Math.max(0, Math.floor((now - t) / 60));
  return minutes < 1
    ? tr('justNow')
    : minutes < 60
      ? tr('minutesAgo', num(tr).format(minutes))
      : tr('hoursAgo', num(tr).format(Math.floor(minutes / 60)));
}
const pending = (s) => ['todo', 'ready', 'review', 'scheduled', 'triage'].includes(s);
function summary(rows, t) {
  const counts = { waiting: 0, running: 0, blocked: 0, pending: 0, unread: 0, done: 0 };
  for (const row of rows) counts[pending(row.state) ? 'pending' : bucket(row)]++;
  const labels = {
    waiting: 'waitingCount',
    running: 'workingCount',
    blocked: 'blockedCount',
    pending: 'pendingCount',
    unread: 'unreadCount',
    done: 'readCount',
  };
  return (
    Object.entries(counts)
      .map(([id, count]) => count && t(labels[id], num(t).format(count), count))
      .filter(Boolean)
      .join(' · ') || t('nothingRunning')
  );
}
const timeout = (promise) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 4000);
    Promise.resolve(promise).then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
const readKey = (row) => JSON.stringify([row.connection || '', row.profile, row.id]);
function consult(storage, row, unread = false) {
  const reads = { ...storage.get('read-state', {}) };
  reads[readKey(row)] = unread ? { at: row.activity_at, unread: true } : { at: row.activity_at };
  storage.set('read-state', reads);
}
function tracked(storage, rows, connection, now = Date.now() / 1000) {
  if (!storage) return rows;
  const reads = { ...storage.get('read-state', {}) };
  const current = new Set();
  let changed = false;
  const track = (row) => {
    if (!row.id) return { ...row, connection };
    const k = readKey({ ...row, connection });
    current.add(k);
    if (row.activity_at == null) return { ...row, connection };
    if (!Object.hasOwn(reads, k)) {
      reads[k] = { at: row.activity_at };
      changed = true;
    }
    return { ...row, connection, unread: !!reads[k].unread || row.activity_at > reads[k].at };
  };
  const result = rows.map((r) => ({ ...track(r), delegations: r.delegations.map(track) }));
  const cutoff = now - 30 * 86400;
  for (const k of Object.keys(reads)) {
    if (!current.has(k) && reads[k].at < cutoff) {
      delete reads[k];
      changed = true;
    }
  }
  if (changed) storage.set('read-state', reads);
  return result;
}
async function fetchActivity(ctx, allProfiles = false) {
  // Requests follow the open chat's profile; the opt-in read goes through the default profile, where the plugin may be the only copy.
  let data;
  // The server that answers: two servers can each have a profile of the same name.
  const connection =
    host.state.focusedSessionOwner.get()?.connectionId || host.state.connectionId.get();
  try {
    data = await ctx.rest(
      allProfiles ? '/activity?profile=default&all_profiles=true' : '/activity',
    );
  } catch (e) {
    // Returned, not thrown: an errored query with no data goes back to the loading state at every poll.
    if (e?.status === 404 || e?.statusCode === 404 || /\b404\b/.test(e?.message || ''))
      return { missing: true };
    throw e;
  }
  data = { ...data, conversations: tracked(ctx.storage, data.conversations, connection, data.now) };
  const profiles = [
    ...new Set(
      data.conversations.filter((r) => r.running && r.source !== 'kanban').map((r) => r.profile),
    ),
  ];
  const active = {},
    failed = [],
    approvals = {};
  await Promise.all(
    profiles.map(async (profile) => {
      try {
        const result = await timeout(host.request('session.active_list', { profile }));
        active[profile] = Object.fromEntries(result.sessions.map((s) => [s.id, s.status]));
      } catch {
        failed.push(profile);
      }
    }),
  );
  await Promise.all(
    data.conversations
      .filter((r) => active[r.profile]?.[r.id] === 'waiting')
      .map(async (r) => {
        try {
          const result = await timeout(
            host.request('approval.pending', { session_id: r.id, profile: r.profile }),
          );
          approvals[key(r)] = result.approvals.length ? 'approval' : 'question';
        } catch {
          approvals[key(r)] = 'question';
        }
      }),
  );
  return {
    ...data,
    failed,
    conversations: data.conversations.map((r) => ({
      ...r,
      connection,
      state: state(r, active, approvals),
      delegations: r.delegations
        .map((d) => ({
          ...d,
          connection,
          state:
            d.state === 'waiting'
              ? 'waiting'
              : d.question
                ? 'question'
                : d.state === 'done' && d.unread
                  ? 'unread'
                  : d.state,
        }))
        .sort(
          (a, b) =>
            ranks.indexOf(bucket(a)) - ranks.indexOf(bucket(b)) || b.updated_at - a.updated_at,
        ),
    })),
  };
}
function open(row, t, intent = 'sidebar', storage, refresh) {
  return Promise.resolve()
    .then(async () => {
      await host.openSession(row.id, { profile: row.profile, intent });
      if (storage && row.activity_at != null) {
        consult(storage, row);
        refresh?.();
      }
      if (row.unread) {
        await change(row, 'sidebar', { unread: false });
        ackStoredSessionId(row.id, row.profile, row.connection || undefined);
      }
    })
    .catch((e) => host.notifyError(e, t('openError')));
}
async function createChat({ project, profile }, name, t = english) {
  if (!project) {
    await host.newChat(profile);
    return null;
  }
  const { projects } = await host.request('projects.list', { profile });
  const found = projects.find((p) => p.id === project && !p.archived);
  if (!found) throw new Error(t('projectMissing', name, profile));
  // Hermes lists a chat only once it has a message, so an unused one stays out of sight.
  const chat = await host.request('session.create', {
    profile,
    project_id: project,
    ...(found.primary_path && { cwd: found.primary_path, cwd_explicit: true }),
  });
  const id = chat.stored_session_id || chat.session_id;
  await host.openSession(id, { profile });
  return id;
}
const defaults = {
  grouping: 'status',
  sort: 'updated',
  status: [],
  project: [],
  profile: [],
  show: { status: true, model: true },
  allProfiles: false,
  open: {},
};
function viewValue(value) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    grouping: ['status', 'project', 'profile'].includes(v.grouping) ? v.grouping : 'status',
    sort: ['updated', 'created', 'tokens'].includes(v.sort) ? v.sort : 'updated',
    status: Array.isArray(v.status) ? v.status : [],
    project: Array.isArray(v.project) ? v.project : [],
    profile: Array.isArray(v.profile) ? v.profile : [],
    show: { status: v.show?.status !== false, model: v.show?.model !== false },
    allProfiles: v.allProfiles === true,
    open: v.open && typeof v.open === 'object' ? v.open : {},
  };
}
const bucket = (r) =>
  waiting(r.state) || r.state === 'waiting'
    ? 'waiting'
    : ['running', 'blocked', 'unread'].includes(r.state)
      ? r.state
      : 'done';
const ranks = ['waiting', 'running', 'blocked', 'unread', 'done'];
function filterRows(rows, view) {
  return rows.filter(
    (r) =>
      (!view.status.length || view.status.includes(bucket(r))) &&
      (!view.project.length || view.project.includes(r.project || '')) &&
      (!view.profile.length || view.profile.includes(r.profile)),
  );
}
function sortRows(rows, sort) {
  const field =
    { created: 'created_at', tokens: 'tokens', updated: 'updated_at' }[sort] || 'updated_at';
  return [...rows].sort(
    (a, b) => (b[field] ?? -1) - (a[field] ?? -1) || (b.updated_at || 0) - (a.updated_at || 0),
  );
}
function viewGroups(rows, view, projects = [], t = english) {
  const absorbed = group(filterRows(rows, view));
  const top = ranks.flatMap((id) => absorbed[id]);
  if (view.grouping === 'status')
    return [
      ['waiting', t('groupWaiting')],
      ['running', t('groupRunning')],
      ['blocked', t('groupBlocked')],
      ['unread', t('groupUnread')],
      ['done', t('groupDone')],
    ]
      .map(([id, label]) => ({
        id: `status:${id}`,
        label,
        rows: sortRows(
          top.filter((r) => bucket(r) === id),
          view.sort,
        ),
      }))
      .filter((g) => g.rows.length);
  const names = Object.fromEntries(projects.map((p) => [p.id, p.name]));
  const groups = new Map();
  for (const r of top) {
    const value = view.grouping === 'project' ? r.project || '' : r.profile;
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(r);
  }
  return [...groups]
    .map(([value, items]) => ({
      id: `${view.grouping}:${value}`,
      label: view.grouping === 'project' ? (value ? names[value] || value : t('noProject')) : value,
      rows: sortRows(items, view.sort).sort(
        (a, b) => ranks.indexOf(bucket(a)) - ranks.indexOf(bucket(b)),
      ),
    }))
    .sort((a, b) => {
      const rank = (g) => Math.min(...g.rows.map((r) => ranks.indexOf(bucket(r))));
      return (
        rank(a) - rank(b) ||
        Math.max(...b.rows.map((r) => r.updated_at || 0)) -
          Math.max(...a.rows.map((r) => r.updated_at || 0))
      );
    });
}
// Every action goes to the server and profile that own the thread, never to the open chat's.
async function call(row, method, params, timeoutMs) {
  const routes = await host.profileRoutes(row.connection || undefined);
  const route = routes.find(
    (r) =>
      r.targetProfile === row.profile && (!row.connection || r.connectionId === row.connection),
  );
  // Without a route Desktop accepts the bare name only when a single server exists, and refuses otherwise.
  return host.requestProfile(
    route || row.profile,
    method,
    { ...params, session_id: row.id, profile: row.profile },
    timeoutMs,
    { spawnPriority: 'foreground' },
  );
}
async function change(row, operation, payload) {
  const send = (expected_revision, expected_generation) =>
    call(row, 'session.mutate', {
      request_id: randomUuid(),
      expected_revision,
      expected_generation,
      operation,
      payload,
    });
  // The list can be 5 s old. A refusal changed nothing and names the current version.
  try {
    return await send(row.revision, row.generation);
  } catch (e) {
    if (typeof e?.data?.revision !== 'number') throw e;
    return send(e.data.revision, e.data.execution_generation);
  }
}
// The gateway refuses these two on a chat it has never loaded; resuming the chat loads it.
async function loaded(row, work) {
  try {
    return await work();
  } catch (e) {
    if (!['not_found', 'runtime_coordination_required'].includes(e?.data?.reason)) throw e;
    await call(row, 'session.resume', { omit_messages: true });
    return work();
  }
}
const inMain = (row) => location.hash.split('?')[0] === `#/${encodeURIComponent(row.id)}`;
async function branch(row) {
  const intent = inMain(row) ? 'in-place' : 'tab';
  const { branched_session_id } = await loaded(row, () => change(row, 'branch', {}));
  await host.openSession(branched_session_id, { profile: row.profile, intent });
}
async function exportChat(row) {
  const { content } = await loaded(row, () =>
    call(row, 'session.export', { format: 'json' }, 60000),
  );
  const part = (value, length) =>
    (value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, length);
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${part(row.title, 48) || 'session'}-${part(row.id, 8)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
export const activityHelpers = {
  state,
  group,
  model,
  usage,
  filterRows,
  sortRows,
  viewGroups,
  viewValue,
  fetchActivity,
  consult,
  createChat,
  change,
  branch,
  exportChat,
  age,
  bundles,
};
const icon = (s) =>
  waiting(s) || s === 'waiting'
    ? 'question'
    : s === 'running'
      ? 'loading'
      : s === 'blocked'
        ? 'warning'
        : s === 'unread'
          ? 'circle-filled'
          : pending(s)
            ? 'circle-outline'
            : 'check';
function Appearance({ row }) {
  const { t } = useI18n();
  // shortcut: the SDK cannot read the current color; show it when a reader is available.
  return jsx(ColorSwatches, {
    clearLabel: t.sidebar.projects.noColor,
    swatches: PROFILE_SWATCHES,
    value: null,
    onChange: (c) => host.sessions.setColor(row.id, c),
  });
}
const action = (icon, label, onSelect, props) =>
  jsxs(ContextMenuItem, {
    onSelect,
    ...props,
    children: [jsx(Codicon, { name: icon, size: '0.875rem' }), jsx('span', { children: label })],
  });
function Projects({ row, run }) {
  const { t: app } = useI18n(),
    t = usePluginI18n(ID);
  const known = useQuery({
    queryKey: ['activity-sidebar-projects', row.profile],
    queryFn: () => host.request('projects.list', { profile: row.profile }),
  });
  const projects = (known.data?.projects || []).filter((p) => !p.archived);
  const move = (membership, message) =>
    run(async () => {
      await change(row, 'sidebar', { project_membership: membership });
      const before =
        row.project_id == null
          ? { state: 'auto' }
          : row.project_id
            ? { state: 'assigned', project_id: row.project_id }
            : { state: 'detached' };
      host.notify({
        kind: 'success',
        message,
        durationMs: 4000,
        action: {
          label: app.notifications.actions.undoArchive,
          onClick: () =>
            run(
              () => change(row, 'sidebar', { project_membership: before }),
              app.sidebar.projects.moveFailed,
            ),
        },
      });
    }, app.sidebar.projects.moveFailed);
  if (known.isLoading)
    return [0, 1, 2].map((i) => jsx(Skeleton, { className: 'mx-2 my-2 h-3 w-32' }, i));
  return [
    jsx(
      'div',
      { className: 'portal-project-submenu-heading', children: t('projectsOf', row.profile) },
      'heading',
    ),
    known.isError
      ? jsx(ContextMenuItem, { disabled: true, children: app.sidebar.projects.moveFailed }, 'error')
      : !projects.length &&
        jsx(
          ContextMenuItem,
          { disabled: true, children: app.sidebar.projects.moveNoProjects },
          'none',
        ),
    ...projects.map((p) =>
      jsxs(
        ContextMenuItem,
        {
          onSelect: () =>
            p.id !== row.project &&
            move({ state: 'assigned', project_id: p.id }, app.sidebar.projects.movedTo(p.name)),
          children: [
            jsx(Codicon, {
              name: p.icon || 'folder',
              size: '0.875rem',
              style: p.color ? { color: p.color } : undefined,
            }),
            jsx('span', { className: 'truncate', children: p.name }),
            p.id === row.project &&
              jsx(Codicon, { className: 'ml-auto', name: 'check', size: '0.75rem' }),
          ],
        },
        p.id,
      ),
    ),
    // A delegation's project is not known (undefined), so it keeps the choice.
    row.project !== null &&
      jsx(
        ContextMenuItem,
        {
          onSelect: () => move({ state: 'detached' }, t('removedProject')),
          children: [
            jsx(Codicon, { name: 'close', size: '0.875rem' }, 'icon'),
            jsx('span', { children: t('removeProject') }, 'label'),
          ],
        },
        'remove',
      ),
  ];
}
// The order, icons and separators of Desktop's own thread menu (session-actions-menu.tsx).
function ThreadMenu({ row, focused, ask, refresh, storage }) {
  const { t: app } = useI18n(),
    t = usePluginI18n(ID),
    r = app.sidebar.row;
  const run = async (work, failed) => {
    try {
      await work();
      await refresh();
    } catch (e) {
      host.notifyError(e, failed);
    }
  };
  const isOpen = focused === row.id;
  const submenu = (icon, label, className, children) =>
    jsxs(ContextMenuSub, {
      children: [
        jsxs(ContextMenuSubTrigger, {
          children: [
            jsx(Codicon, { name: icon, size: '0.875rem' }),
            jsx('span', { children: label }),
          ],
        }),
        jsx(ContextMenuSubContent, { className, children }),
      ],
    });
  const archive = () =>
    run(async () => {
      await change(row, 'sidebar', { archived: true, pinned: false });
      await refresh();
      host.notify({
        kind: 'success',
        message: app.desktop.archived,
        durationMs: 5000,
        action: {
          label: app.notifications.actions.undoArchive,
          onClick: () =>
            run(() => change(row, 'sidebar', { archived: false }), app.desktop.unarchiveFailed),
        },
      });
    }, app.desktop.archiveFailed);
  return [
    isOpen
      ? jsxs(
          ContextMenuItem,
          {
            disabled: true,
            'aria-label': r.openInNewTabAlreadyOpen,
            children: [
              jsx(Codicon, { name: 'browser', size: '0.875rem' }, 'icon'),
              jsx('span', { className: 'whitespace-nowrap', children: r.openInNewTab }, 'label'),
              jsx(
                'span',
                {
                  className: 'ms-auto shrink-0 ps-4 whitespace-nowrap text-(--ui-text-tertiary)',
                  children: r.alreadyOpen,
                },
                'hint',
              ),
            ],
          },
          'tab',
        )
      : action('browser', r.openInNewTab, () => open(row, t, 'tab', storage, refresh)),
    action('link-external', r.newWindow, () => open(row, t, 'window', storage, refresh)),
    jsx(ContextMenuSeparator, {}),
    action('edit', r.rename, () => ask({ kind: 'rename', row })),
    action('pin', row.pinned ? r.unpin : r.pin, () =>
      run(() => change(row, 'sidebar', { pinned: !row.pinned }), row.pinned ? r.unpin : r.pin),
    ),
    action(row.unread ? 'mail-read' : 'mail', row.unread ? r.markRead : r.markUnread, () =>
      run(async () => {
        await change(row, 'sidebar', { unread: !row.unread });
        if (storage && row.activity_at != null) consult(storage, row, !row.unread);
        if (row.unread) ackStoredSessionId(row.id, row.profile, row.connection || undefined);
      }, r.unreadFailed),
    ),
    submenu('symbol-color', app.sidebar.projects.menuAppearance, 'p-2', jsx(Appearance, { row })),
    jsx(CopyButton, {
      appearance: 'context-menu-item',
      errorMessage: r.copyIdFailed,
      iconClassName: 'size-3.5 text-current',
      label: r.copyId,
      onCopyError: (e) => host.notifyError(e, r.copyIdFailed),
      text: row.id,
    }),
    jsx(ContextMenuSeparator, {}),
    action('repo-forked', r.branchFrom, () => run(() => branch(row), app.desktop.branchFailed)),
    action('cloud-download', r.export, () =>
      run(async () => {
        await exportChat(row);
        host.notify({ kind: 'success', message: app.desktop.sessionExported, durationMs: 2000 });
      }, app.desktop.sessionExportFailed),
    ),
    submenu('folder', app.sidebar.projects.moveToProject, undefined, jsx(Projects, { row, run })),
    jsx(ContextMenuSeparator, {}),
    action('archive', r.archive, archive),
    action('trash', app.common.delete, () => ask({ kind: 'delete', row }), {
      variant: 'destructive',
      className: 'text-destructive focus:text-destructive',
    }),
  ];
}
function Rename({ row, close, refresh }) {
  const { t: app } = useI18n(),
    r = app.sidebar.row;
  const [value, setValue] = useState(row.title || '');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    if (value.trim() === (row.title || '').trim()) return close();
    setBusy(true);
    try {
      await change(row, 'sidebar', { title: value.trim() });
      host.notify({ kind: 'success', message: r.renamed, durationMs: 2000 });
      close();
      await refresh();
    } catch (e) {
      host.notifyError(e, r.renameFailed);
    } finally {
      setBusy(false);
    }
  };
  return jsx(Dialog, {
    open: true,
    onOpenChange: (o) => !o && close(),
    children: jsxs(DialogContent, {
      className: 'max-w-md',
      children: [
        jsx(DialogHeader, { children: jsx(DialogTitle, { children: r.renameTitle }) }),
        jsx(Input, {
          'aria-label': r.renameTitle,
          autoFocus: true,
          disabled: busy,
          placeholder: r.untitledPlaceholder,
          value,
          onFocus: (e) => e.target.select(),
          onChange: (e) => setValue(e.target.value),
          onKeyDown: (e) => {
            if (isSubmitEnter(e)) {
              e.preventDefault();
              submit();
            }
          },
        }),
        jsxs(DialogFooter, {
          children: [
            jsx(Button, {
              type: 'button',
              variant: 'ghost',
              disabled: busy,
              onClick: close,
              children: app.common.cancel,
            }),
            jsx(Button, {
              type: 'button',
              disabled: busy,
              onClick: submit,
              children: app.common.save,
            }),
          ],
        }),
      ],
    }),
  });
}
function Delete({ row, close, refresh }) {
  const { t: app } = useI18n(),
    r = app.sidebar.row;
  return jsx(ConfirmDialog, {
    open: true,
    destructive: true,
    title: r.deleteTitle,
    description: r.deleteDesc(row.title || r.untitledPlaceholder),
    confirmLabel: app.common.delete,
    busyLabel: r.deleting,
    doneLabel: r.deleted,
    onClose: close,
    onConfirm: async () => {
      await change(row, 'delete', {});
      refresh();
    },
  });
}
function Entry({ row, now, focused, show, ask, refresh, storage, delegation = false }) {
  const t = usePluginI18n(ID);
  const [expanded, setExpanded] = useState(false);
  const isCard = delegation && row.kind === 'card';
  const text = t(isCard && row.state === 'done' ? 'cardDone' : `state_${row.state}`);
  const title = row.title || t('untitled');
  const second = `${delegation && !isCard ? t('subagent') : row.profile || 'default'} · ${text || row.state} · ${age(row.updated_at, now, t)}`;
  const metric = (name, label, value) =>
    jsxs('span', {
      className: 'metric',
      children: [
        jsx(Tip, {
          label,
          children: jsx('span', {
            'aria-label': label,
            role: 'img',
            children: jsx(Codicon, { name }),
          }),
        }),
        value,
      ],
    });
  const stateLabel = (text || row.state).replace(/^./, (c) => c.toUpperCase());
  const point = jsx(Codicon, {
    name: icon(row.state),
    className: row.state === 'running' ? 'activity-spin' : undefined,
    'aria-hidden': true,
  });
  const content = [
    jsx(SidebarRowLead, {
      children: jsx(Tip, {
        label: stateLabel,
        children: jsx('span', {
          className: `activity-state activity-${bucket(row)}`,
          role: 'img',
          'aria-label': stateLabel,
          children: point,
        }),
      }),
    }),
    jsxs('span', {
      className: 'lines',
      children: [
        jsx('span', {
          className: `portal-session-title ${row.unread ? 'activity-unread-title' : row.state === 'done' ? 'activity-read-title' : ''}`,
          title,
          children: title,
        }),
        show.status && jsx('span', { className: 'meta', children: second }),
        show.model &&
          (!delegation || row.model) &&
          jsxs('span', {
            className: 'meta metrics',
            children: [
              metric('chip', t('model'), row.model ? model(row.model, t) : t('notMeasured')),
              ' · ',
              metric(
                'comment-discussion',
                t('turnsTooltip'),
                row.calls == null ? t('notMeasured') : num(t).format(row.calls),
              ),
              ' · ',
              row.tokens == null || (row.calls > 0 && !row.tokens)
                ? t('tokensMissing')
                : `${num(t).format(row.tokens)}\u00a0tokens`,
            ],
          }),
      ],
    }),
  ];
  const ds = row.delegations || [];
  const button = jsxs(RowButton, {
    className: 'portal-session-row',
    'aria-current': focused === row.id ? 'page' : undefined,
    onClick: (e) =>
      open(
        row,
        t,
        !(e.metaKey || e.ctrlKey) ? 'sidebar' : e.shiftKey ? 'window' : 'tab',
        storage,
        refresh,
      ),
    children: content,
  });
  const menu = jsxs(ContextMenu, {
    children: [
      jsx(ContextMenuTrigger, { asChild: true, children: button }),
      jsx(ContextMenuContent, {
        className: 'w-max min-w-40',
        children: jsx(ThreadMenu, { row, focused, ask, refresh, storage }),
      }),
    ],
  });
  return jsxs('div', {
    children: [
      jsx('div', {
        className: 'portal-session-item',
        children: row.id
          ? menu
          : jsxs('div', { className: 'portal-session-row', children: content }),
      }),
      ds.length > 0 &&
        jsxs('div', {
          className: 'sub',
          children: [
            jsxs('button', {
              className: 'more',
              type: 'button',
              'aria-expanded': expanded,
              onClick: () => setExpanded(!expanded),
              children: [
                jsx(Codicon, { name: expanded ? 'chevron-down' : 'chevron-right' }),
                ` ${t('delegations', num(t).format(ds.length), ds.length)} · ${summary(ds, t)}`,
              ],
            }),
            expanded &&
              ds.map((d, i) =>
                jsx(
                  Entry,
                  { row: d, now, focused, show, ask, refresh, storage, delegation: true },
                  `${d.kind}-${d.id || d.card}-${i}`,
                ),
              ),
          ],
        }),
    ],
  });
}
function ActivityTitle() {
  const t = usePluginI18n(ID);
  return t('activity');
}
const openMenu = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, clientX: r.left, clientY: r.bottom }),
  );
};
function Pane({ ctx }) {
  const t = usePluginI18n(ID);
  const profile = useValue(host.state.profile);
  const [view, setView] = useState(() => viewValue(ctx.storage.get('view', defaults)));
  const [limits, setLimits] = useState({});
  // Held here, not in the row: a row that changes group is rebuilt and would close its own dialog.
  const [dialog, setDialog] = useState(null);
  const focused = useValue(host.state.focusedStoredSessionId);
  const query = useQuery({
    queryKey: ['activity-sidebar', view.allProfiles ? 'all' : profile],
    queryFn: () => fetchActivity(ctx, view.allProfiles),
    refetchInterval: 5000,
  });
  const missing = query.data?.missing,
    data = missing ? undefined : query.data,
    rows = data?.conversations || [];
  const groups = viewGroups(rows, view, data?.projects || [], t);
  const at = focused || `draft:${profile}`,
    row = rows.find((r) => r.id === focused);
  const lastFocus = useRef(null);
  useEffect(() => {
    const identity = JSON.stringify([
      host.state.focusedSessionOwner.get()?.connectionId || host.state.connectionId.get(),
      profile,
      focused,
    ]);
    if (!focused) {
      lastFocus.current = null;
      return;
    }
    if (lastFocus.current?.identity !== identity)
      lastFocus.current = { identity, consulted: false };
    if (row && row.profile === profile && row.activity_at != null && !lastFocus.current.consulted) {
      lastFocus.current.consulted = true;
      consult(ctx.storage, row);
      query.refetch();
    }
  }, [focused, profile, row, ctx.storage]);
  const [pick, setPick] = useState(null);
  useEffect(() => setPick((p) => (p?.at === at ? p : null)), [at]);
  const picked = pick?.at === at ? pick : null;
  // Chats outside the list: older than 24 hours, or without a first message.
  const chat = useQuery({
    queryKey: ['activity-sidebar-chat', profile, focused],
    queryFn: () => host.request('session.info', { session_id: focused, profile }),
    enabled: !!focused && !row && !picked && !query.isLoading,
    retry: 3,
  });
  const target = picked || {
    profile,
    project: (row ? row.project : focused && chat.data?.project?.id) || '',
  };
  const known = useQuery({
    queryKey: ['activity-sidebar-projects', target.profile],
    queryFn: () => host.request('projects.list', { profile: target.profile }),
    refetchInterval: 60000,
  });
  const agents = useQuery({
    queryKey: ['activity-sidebar-profiles'],
    queryFn: () => host.profiles.list(),
    refetchInterval: 60000,
  });
  const available = (known.data?.projects || []).filter((p) => !p.archived);
  const projectName = (id) =>
    id
      ? [...available, ...(data?.projects || []), chat.data?.project, picked?.named].find(
          (p) => p?.id === id,
        )?.name || id
      : t('noProject');
  const targetReady =
    !(focused && !row && !picked && (query.isLoading || chat.isLoading)) &&
    (!target.project || projectName(target.project) !== target.project || !known.isLoading);
  const [creating, setCreating] = useState(null);
  const create = async (to, from) => {
    if (creating) return;
    setCreating(from);
    const name = projectName(to.project);
    try {
      const id = await createChat(to, name, t);
      if (id) setPick({ ...to, at: id, named: { id: to.project, name } });
    } catch (e) {
      host.notifyError(e, t('createError'));
    } finally {
      setCreating(null);
    }
  };
  const choice = (field, label, options) =>
    jsxs(
      ContextMenuSub,
      {
        children: [
          jsx(ContextMenuSubTrigger, {
            children: `${label} · ${options.find((x) => x[0] === target[field])?.[1] || (field === 'project' ? projectName(target.project) : target.profile)}`,
          }),
          jsx(ContextMenuSubContent, {
            children: options.map(([id, text]) =>
              jsx(
                ContextMenuCheckboxItem,
                {
                  checked: target[field] === id,
                  onSelect: (e) => {
                    e.preventDefault();
                    setPick({
                      ...target,
                      [field]: id,
                      at,
                      named: { id: target.project, name: projectName(target.project) },
                    });
                  },
                  children: text,
                },
                id,
              ),
            ),
          }),
        ],
      },
      field,
    );
  const save = (next) => {
    setView(next);
    ctx.storage.set('view', next);
  };
  const reset = () => save(viewValue({ allProfiles: view.allProfiles }));
  const change = (field, value) => save({ ...view, [field]: value });
  const customized =
    !view.show.status ||
    !view.show.model ||
    view.grouping !== 'status' ||
    view.sort !== 'updated' ||
    view.status.length ||
    view.project.length ||
    view.profile.length;
  const hasFilters = view.status.length || view.project.length || view.profile.length;
  const isOpen = (id) => view.open[id] ?? id !== 'status:done';
  const allClosed = groups.length > 0 && groups.every((g) => !isOpen(g.id));
  const choose = (field, value, multi) =>
    multi
      ? change(
          field,
          view[field].includes(value)
            ? view[field].filter((x) => x !== value)
            : [...view[field], value],
        )
      : change(field, value);
  const submenu = (label, field, options, multi = false) =>
    jsxs(
      ContextMenuSub,
      {
        children: [
          jsx(ContextMenuSubTrigger, {
            children:
              field === 'grouping'
                ? `${label} · ${options.find((x) => x[0] === view[field])?.[1]}`
                : label,
          }),
          jsx(ContextMenuSubContent, {
            children: options.map(([id, text]) =>
              jsx(
                ContextMenuCheckboxItem,
                {
                  checked: multi ? view[field].includes(id) : view[field] === id,
                  onSelect: (e) => {
                    e.preventDefault();
                    choose(field, id, multi);
                  },
                  children: text,
                },
                id,
              ),
            ),
          }),
        ],
      },
      field,
    );
  const projectOptions = (data?.projects || [])
    .map((p) => [p.id, p.name])
    .concat([['', t('noProject')]]);
  for (const id of view.project) {
    if (!projectOptions.some(([value]) => value === id)) projectOptions.push([id, projectName(id)]);
  }
  const profiles = [...new Set(rows.map((r) => r.profile))].sort().map((p) => [p, p]);
  for (const profile of view.profile) {
    if (!profiles.some(([value]) => value === profile)) profiles.push([profile, profile]);
  }
  const menu = jsxs(ContextMenu, {
    children: [
      jsx(ContextMenuTrigger, {
        asChild: true,
        children: jsx('button', {
          type: 'button',
          className: 'portal-sidebar-search-toggle',
          'aria-label': t('filters'),
          'data-active': customized ? 'true' : undefined,
          onClick: openMenu,
          children: jsx(Codicon, { name: 'list-filter' }),
        }),
      }),
      jsxs(ContextMenuContent, {
        children: [
          submenu(t('grouping'), 'grouping', [
            ['status', t('status')],
            ['project', t('project')],
            ['profile', t('profile')],
          ]),
          submenu(t('sort'), 'sort', [
            ['updated', t('updated')],
            ['created', t('created')],
            ['tokens', 'Tokens'],
          ]),
          jsx(ContextMenuSeparator, {}),
          jsx('div', {
            className: 'px-2 py-1 text-xs text-(--ui-text-tertiary)',
            children: t('show'),
          }),
          ...[
            ['status', 'statusLine'],
            ['model', 'modelLine'],
          ].map(([id, label]) =>
            jsx(
              ContextMenuCheckboxItem,
              {
                checked: view.show[id],
                onSelect: (e) => {
                  e.preventDefault();
                  change('show', { ...view.show, [id]: !view.show[id] });
                },
                children: t(label),
              },
              id,
            ),
          ),
          jsx(ContextMenuSeparator, {}),
          jsx('div', {
            className: 'px-2 py-1 text-xs text-(--ui-text-tertiary)',
            children: t('filters'),
          }),
          submenu(
            t('status'),
            'status',
            [
              ['waiting', t('groupWaiting')],
              ['running', t('groupRunning')],
              ['blocked', t('groupBlocked')],
              ['unread', t('groupUnread')],
              ['done', t('done')],
            ],
            true,
          ),
          submenu(t('project'), 'project', projectOptions, true),
          submenu(t('profile'), 'profile', profiles, true),
          jsx(ContextMenuCheckboxItem, {
            checked: view.allProfiles,
            onSelect: (e) => {
              e.preventDefault();
              save({ ...view, allProfiles: !view.allProfiles, profile: [] });
            },
            children: t('allProfiles'),
          }),
          jsx(ContextMenuSeparator, {}),
          jsx(ContextMenuItem, {
            onSelect: () =>
              change('open', {
                ...view.open,
                ...Object.fromEntries(groups.map((g) => [g.id, allClosed])),
              }),
            children: allClosed ? t('expandAll') : t('collapseAll'),
          }),
          !!customized && jsx(ContextMenuItem, { onSelect: reset, children: t('reset') }),
        ],
      }),
    ],
  });
  const newChat = jsxs('div', {
    className: 'portal-new-session',
    children: [
      jsxs('button', {
        type: 'button',
        className: 'portal-new-session-main',
        'aria-busy': creating === 'line',
        onClick: () => targetReady && create(target, 'line'),
        children: [
          jsx(Codicon, {
            name: creating === 'line' ? 'loading' : 'add',
            spinning: creating === 'line',
            className: 'portal-new-session-icon',
          }),
          jsxs('span', {
            className: 'lines',
            children: [
              jsx('span', { className: 'portal-new-session-label', children: t('newChat') }),
              targetReady
                ? jsx('span', {
                    className: 'meta',
                    children: `${projectName(target.project)} · ${target.profile}`,
                  })
                : jsx(Skeleton, { className: 'skeleton' }),
            ],
          }),
        ],
      }),
      jsxs(ContextMenu, {
        children: [
          jsx(ContextMenuTrigger, {
            asChild: true,
            children: jsx('button', {
              type: 'button',
              className: 'portal-new-session-picker',
              'aria-label': t('chooseTarget'),
              'aria-haspopup': 'menu',
              onClick: openMenu,
              children: jsx(Codicon, { name: 'chevron-down', className: 'portal-section-chevron' }),
            }),
          }),
          jsxs(ContextMenuContent, {
            children: [
              choice('project', t('project'), [
                ['', t('noProject')],
                ...available.map((p) => [p.id, p.name]),
              ]),
              choice(
                'profile',
                t('profile'),
                (agents.data?.profiles || [{ name: target.profile }]).map((p) => [p.name, p.name]),
              ),
            ],
          }),
        ],
      }),
    ],
  });
  const plus = (g) => {
    const value = g.id.slice(g.id.indexOf(':') + 1);
    const to =
      view.grouping === 'project'
        ? { project: value, profile: g.rows[0].profile }
        : { project: target.project, profile: value };
    const label = t(
      'newChatIn',
      view.grouping === 'project' ? g.label : projectName(to.project),
      to.profile,
    );
    return jsx(Tip, {
      label,
      children: jsx('button', {
        type: 'button',
        className: 'portal-section-action',
        'aria-label': label,
        'aria-busy': creating === g.id,
        onClick: () => (view.grouping === 'project' || targetReady) && create(to, g.id),
        children: jsx(Codicon, {
          name: creating === g.id ? 'loading' : 'add',
          spinning: creating === g.id,
        }),
      }),
    });
  };
  return jsxs('div', {
    className: 'portal-sidebar activity-sidebar',
    children: [
      jsxs('div', {
        className: 'activity-head',
        children: [
          jsx('div', {
            className: 'portal-sidebar-brand',
            children: jsx('div', { className: 'portal-sidebar-wordmark', children: t('activity') }),
          }),
          menu,
        ],
      }),
      newChat,
      jsxs('div', {
        className: 'activity-scroll',
        children: [
          query.isLoading &&
            !query.data &&
            [0, 1, 2].map((i) =>
              jsxs(
                'div',
                {
                  className: 'placeholder',
                  children: [
                    jsx(Skeleton, { className: 'skeleton' }),
                    jsx(Skeleton, { className: 'skeleton' }),
                    jsx(Skeleton, { className: 'skeleton' }),
                  ],
                },
                i,
              ),
            ),
          (missing || query.isError) &&
            jsxs('div', {
              className: 'message',
              children: [
                missing
                  ? t('notLoaded', view.allProfiles ? 'default' : profile || 'default')
                  : data
                    ? t('updateError')
                    : t('readError'),
                missing && !view.allProfiles
                  ? jsx('button', {
                      type: 'button',
                      onClick: () => save({ ...view, allProfiles: true, profile: [] }),
                      children: t('allProfiles'),
                    })
                  : jsx('button', {
                      type: 'button',
                      onClick: () => query.refetch(),
                      children: t('retry'),
                    }),
              ],
            }),
          data &&
            data.errors.length > 0 &&
            jsx('div', { className: 'message', children: t('incomplete', data.errors.join(', ')) }),
          data &&
            data.failed.length > 0 &&
            jsx('div', {
              className: 'message',
              children: t('statusError', data.failed.join(', ')),
            }),
          data &&
            !groups.length &&
            jsxs('div', {
              className: 'message',
              children: [
                hasFilters ? t('noFiltered') : t('noRecent'),
                !!hasFilters &&
                  jsx('button', { type: 'button', onClick: reset, children: t('reset') }),
              ],
            }),
          groups.map((g) => {
            const opened = isOpen(g.id),
              cap =
                view.grouping === 'status'
                  ? g.id === 'status:done'
                    ? limits[g.id] || 50
                    : Infinity
                  : limits[g.id] || 5;
            let done = 0;
            const visible = g.rows.filter((r) => bucket(r) !== 'done' || ++done <= cap),
              remaining = done - Math.min(done, cap);
            return jsxs(
              'section',
              {
                children: [
                  jsxs('div', {
                    className: 'portal-section-header',
                    children: [
                      jsxs('button', {
                        type: 'button',
                        className: 'portal-section-title',
                        'aria-expanded': opened,
                        onClick: () => change('open', { ...view.open, [g.id]: !opened }),
                        children: [
                          jsx('span', { className: 'portal-section-label', children: g.label }),
                          jsx(Codicon, {
                            name: 'chevron-down',
                            className: 'portal-section-chevron',
                          }),
                          jsx('span', {
                            className: 'portal-section-count',
                            children: `${num(t).format(g.rows.length)}${g.id === 'status:done' && data?.truncated ? '+' : ''}`,
                          }),
                        ],
                      }),
                      view.grouping !== 'status' && plus(g),
                    ],
                  }),
                  opened &&
                    visible.map((r) =>
                      jsx(
                        Entry,
                        {
                          row: r,
                          now: data.now,
                          focused,
                          show: view.show,
                          ask: setDialog,
                          refresh: query.refetch,
                          storage: ctx.storage,
                        },
                        key(r),
                      ),
                    ),
                  opened &&
                    remaining > 0 &&
                    jsx('button', {
                      type: 'button',
                      className: 'more',
                      onClick: () =>
                        setLimits({
                          ...limits,
                          [g.id]: cap + (view.grouping === 'status' ? 50 : 5),
                        }),
                      children:
                        view.grouping === 'status'
                          ? t('showNext')
                          : t('showMore', num(t).format(remaining)),
                    }),
                ],
              },
              g.id,
            );
          }),
        ],
      }),
      dialog &&
        jsx(dialog.kind === 'delete' ? Delete : Rename, {
          row: dialog.row,
          close: () => setDialog(null),
          refresh: query.refetch,
        }),
      jsx('style', { children: css }),
    ],
  });
}
const css = `
.activity-sidebar {display:flex;flex-direction:column;color:var(--ui-text-primary)}
.activity-sidebar .activity-head {display:flex;flex:none;justify-content:space-between;gap:var(--portal-sidebar-action-gap, 8px);padding:8px var(--portal-sidebar-head-end, 16px)}
.activity-sidebar .portal-new-session {margin:0 var(--portal-sidebar-gutter, 16px) 4px}
.activity-sidebar .portal-new-session > button,.activity-sidebar .portal-section-action {display:flex;align-items:center;cursor:pointer}
.activity-sidebar .portal-new-session-main {padding-block:6px;text-align:start}
.activity-sidebar .portal-section-action {justify-content:center;flex:none}
.activity-sidebar :is(.portal-new-session > button,.portal-section-action):focus-visible {outline:2px solid var(--ui-accent);outline-offset:-2px}
.activity-sidebar .activity-state {display:grid;place-items:center;width:100%;height:100%}
.activity-sidebar .activity-waiting {color:var(--ui-warning, var(--ui-accent))}
.activity-sidebar .activity-running,.activity-sidebar .activity-unread {color:var(--ui-accent)}
.activity-sidebar .activity-blocked {color:var(--ui-red, var(--ui-accent))}
.activity-sidebar .activity-done,.activity-sidebar .activity-read-title {color:var(--ui-text-tertiary)}
.activity-sidebar .activity-unread-title {font-weight:700}
.activity-sidebar .activity-spin {animation:activity-spin 1.5s linear infinite}
@keyframes activity-spin {to {transform:rotate(360deg)}}
.activity-sidebar .portal-session-row:not(:has(.meta)) {align-items:center;min-height:0}
.activity-sidebar .activity-scroll {min-height:0;overflow-y:auto;padding:0 var(--portal-sidebar-gutter, 16px)}
.activity-sidebar .portal-session-row {height:auto;padding-block:5px;align-items:flex-start}
.activity-sidebar .lines {display:flex;flex:1;min-width:0;flex-direction:column}
.activity-sidebar .portal-session-title,.activity-sidebar .meta {display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.activity-sidebar .meta,.activity-sidebar .message,.activity-sidebar .more {color:var(--portal-sidebar-meta, var(--ui-text-tertiary));font-size:var(--portal-type-meta-size, 12px)}
.activity-sidebar .meta.metrics {white-space:normal}
.activity-sidebar .metric {display:inline-flex;align-items:center;gap:3px}
.activity-sidebar .metric svg {width:12px;height:12px}
.activity-sidebar .sub {margin-left:18px;border-left:1px solid var(--ui-stroke-tertiary)}
.activity-sidebar .more,.activity-sidebar .message {padding:6px}
.activity-sidebar .message button {text-decoration:underline}
.activity-sidebar .placeholder {padding:6px}.activity-sidebar .skeleton {height:10px;margin:4px 0;width:75%}
`;
export default {
  id: ID,
  name: 'Activity',
  register(ctx) {
    ctx.i18n.register(bundles);
    ctx.register({
      id: 'pane-bottom',
      area: 'panes',
      title: ctx.i18n.t('activity'),
      data: {
        tabTitle: () => jsx(ActivityTitle, {}),
        placement: 'left',
        collapsible: true,
        headerVeto: true,
        dock: { pane: 'sessions', pos: 'bottom' },
        height: '40vh',
      },
      render: () => jsx(Pane, { ctx }),
    });
  },
};
