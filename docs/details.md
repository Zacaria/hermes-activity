# Activity details

## Conversations and view settings

Activity shows conversations active in the last 24 hours. Status priority is: needs an answer (clarification, approval, linked card needing input, or a final assistant question), working (session or delegation), blocked linked card, finished unread, then finished read. A question mark in the last paragraph of the latest assistant message marks it as needing an answer, excluding code and URLs; a user reply clears it. Conversations are read when first observed by Activity. Later activity makes them unread until you open or consult them. The selected grouping stays in place; status icons and tooltips distinguish states without adding a row. Rows show profile, status, age, model, turns (model calls) and tokens (input, output and cache); unavailable values are marked as not measured. The list includes running or waiting conversations (final assistant question, waiting linked card, or delegation question) and up to 100 other recent conversations. Archived, hidden, cron, subagent, one-shot and tool sessions are excluded from the top-level list. Recent subagents and linked Kanban cards appear beneath their parent conversation.

On refresh, Activity drops local read-state timestamps older than 30 days for conversations and delegations absent from the response. If one returns after its timestamp was removed, Activity treats it as newly observed and marks it read locally.

Click a conversation to focus it if already open; otherwise it replaces the current chat, exactly as in the Chats sidebar: the last focused chat of a split layout, or the main chat when all chats share one tab strip. Cmd/Ctrl-click opens a tab, Shift+Cmd/Ctrl-click a window.

Right-click a conversation, or a delegation that has a chat, for the same menu as in the Chats sidebar: **Open in new tab**, **New window**, **Rename**, **Pin**, **Mark as unread**, **Appearance**, **Copy ID**, **Branch**, **Export**, **Move to project**, **Archive** and **Delete**. Labels come from Hermes, in its language. Archive and Move to project offer Undo; Delete asks for confirmation. A chat with a turn in progress cannot be deleted. Cards without a chat have no menu.

Session mutations, export and resume look up the row's profile route on the server that supplied it, falling back to the profile name if no route is found. Opening a chat or branch passes the profile name to Desktop, without an explicit server; the project list for Move to project also passes only the profile name. Appearance sets a color through the Desktop SDK using the session ID. Behavior with multiple servers has not been verified.

Differences from the Chats sidebar: **Export** saves Hermes' full session file (the one `/save json` writes). Archived or deleted chats remain open in their tabs. **Appearance** changes or clears the color but does not mark the current color.

**New chat** uses the project and profile of the open chat; its arrow lets you pick another project or profile. When grouped by project or profile, each group also has a **+**: a project's + uses the profile of the group's first chat, and a profile's + keeps the current project. The project must be available in the target profile; otherwise Activity says so and creates nothing. A chat appears in the list after its first message.

Use **Filters** to group, sort and filter the list. Under **Show**, _Status and time_ and _Model and tokens_ hide or show each detail line. The status icon names the status in its tooltip. Grouping, sorting, filters, visible lines and expanded groups are saved in Desktop plugin storage; **Reset** restores the default view but keeps the all-profiles choice.

Only the active profile is read by default. To include other profiles, select **Include all profiles** in Filters. This choice is saved until you turn it off.

## Profiles and local installation

The plugin installs as `activity-sidebar`, the name to use with `hermes plugins update` or `remove`. Versions up to 0.4.2 installed as `hermes-activity`: remove that one (`hermes plugins remove hermes-activity`, and the folder `~/.hermes/desktop-plugins/hermes-activity` on the Desktop machine), or Activity shows twice.

Install and enable the server plugin in `default` to use **Include all profiles** from any chat. With that option off, Activity asks the profile of the open chat. If the plugin is not enabled there, the pane says so and offers **Include all profiles**. To keep reading one profile only, install the plugin in that profile too:

```sh
hermes -p <profile> plugins install Zacaria/hermes-activity --enable
```

With **Include all profiles** on, Activity asks the `default` profile, which reads every profile on that Hermes server, whichever chat is open.

For development from a local checkout, install the server half with `hermes -p default plugins install file://<absolute-path-to-checkout> --enable`. On the Desktop machine, copy `desktop/plugin.js` to `~/.hermes/desktop-plugins/activity-sidebar/plugin.js` and place a `.hermes-package.json` alongside it containing `{"package":"activity-sidebar","version":"0.6.1"}`. Enable the Desktop half in Plugins. Keep the server and Desktop halves on the same version. Hermes 1.1.0 or later is required.

## Data and privacy

The server reads the active profile's `state.db` (sessions, timestamps and the latest user or assistant message content per session to detect questions). With **Include all profiles** enabled, it also reads other profiles' `state.db` files. It reads shared Kanban databases for linked cards and workspace-to-project mappings, and `projects.db` for project names and folders. These databases are opened read-only; message content is used for question detection, not returned in the activity response.

The Desktop plugin calls Hermes `session.active_list` and `approval.pending` for displayed running conversations, and `openSession` when a conversation is selected. After opening an unread conversation it requests `session.mutate` to mark it read and acknowledges it in Desktop storage; a failed mutation is reported. Copy ID writes the selected identifier to the system clipboard. Menu actions call Hermes `session.mutate` (rename, pin, read state, project, archive, branch, delete), `session.export`, `projects.list` and, for a chat the server has not loaded yet, `session.resume`; the server half of the plugin opens its databases read-only. Appearance calls the Desktop SDK to set a color. Export downloads the session as JSON. For New chat the plugin reads the profile names, the target profile's projects (`projects.list`) and, when the open chat is not in the list, its project (`session.info`); creating a chat calls `session.create` with the project and its folder, or Desktop's own new chat without a project. Several calls pass a profile name without an explicit server route, as described above. This plugin makes no third-party network calls. View preferences and Activity's own per-server, per-profile read-state timestamps are written to Desktop plugin storage; they are local to that Desktop installation.

## Tests

```sh
# From a Python environment with pytest and fastapi; hermes_sdk comes from the Hermes checkout
PYTHONPATH=<path-to-hermes-agent> python -m pytest -q tests
# Node 22 or later
node --test tests/desktop.test.mjs
```

The gateway test runs `tests/gateway_client.mjs`, which uses the global `WebSocket` that Node provides from version 22. With an older `node` on `PATH` the test is skipped and says why.
