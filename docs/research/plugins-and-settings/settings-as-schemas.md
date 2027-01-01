# Settings pages as schemas

Which pages of Settings can be a schema that the web, iOS and Android all draw, why the others can't, and what would have to change?

- **Examined:** this UI's pages and schemas, on 2026-12-30, and how it reorders a list, on 2026-12-31. What the server does is from this UI's requests and [server issues](../../server-issues.md). Nothing was run.
- **Versions:** this UI 0.3.1, and its `main` of 2026-12-31 for reordering a list
- **Informs:** [the spec for settings forms](../../specs/settings-forms.md) and [Settings](../../features/settings.md)

The plan is in [One Settings](settings-and-plugin-config.md).

## Summary

- **No page is data alone today.** The schemas are TypeScript, and several are built from what the server answers. How a page loads, converts, saves and asks for a restart is code.
- **Every page needs a binding:** a description of where its values are and how the form's fields map to them. For Boat and Data timeouts that is all that is missing.
- **Most other pages need a few additions to the format,** such as hiding a setting under a condition or taking choices from the server.
- **What is left isn't forms.** It is flows, live streams and special editors, better drawn by each platform.
- **Source priority and saving a connection wait for the server** before they can be data from end to end.

## Decisions

1. **As much of Settings as possible becomes schemas now.** What doesn't fit is dealt with later.
2. **A list can be put in order by dragging.** The `uiSchema` says whether a list can be reordered, and each platform draws a drag handle in place of the up and down buttons. See [putting a list in order](#putting-a-list-in-order).

## Page by page

"Has a schema" says how much of the page is a JSON Schema in [src/settings](../../../src/settings) today. The binding every page needs isn't repeated in each row.

| Page | Has a schema | Why it can't be data as it is | What would have to change |
| --- | --- | --- | --- |
| **Boat** | All of it | The server replaces the whole boat, so fields the form doesn't show are sent back too, and an empty number has to be left out | Only the binding |
| **Data timeouts** | All of it | The form's groups differ from the server's | Only the binding |
| **Network** | All of it | The ports are hidden when a service manager sets them. "Trust a reverse proxy" is hidden when the server was started with a list of proxies | Conditions |
| **Security options** | All of it | They can't be changed when the server was started with its admin set from outside. The server drops what it isn't sent. Only "Allowed websites" waits for a restart. A session expiration that isn't in the list stays a choice | Conditions, a restart keyword for each field, and keeping a saved value that isn't in the list |
| **Server features** | All of it | It lists only the features the server reports, with any this UI doesn't know. Before disabling one this UI knows the consequences of, it says what stops working and asks. Any other is disabled without a question | Fields taken from the server's answer, and a question before saving |
| **GPS antennas** | All of it | The sources come from live data. Port and starboard are saved as the sign of a number. A new antenna needs an ID | Choices from the server, a conversion between a side and a sign, and generated IDs |
| **Data logs** | The settings | The files are a list, with downloads | A list that is only read, and a download |
| **History** | None | The choices are the plugins that keep history. The page says when the chosen one is disabled or missing | Choices from the server, and a status |
| **Users** | Each form | Adding, opening and removing a user. Someone can't remove themself or the only admin | A list of records, and conditions |
| **Devices** | Each form | Opening and removing a device, and when its access expires | A list of records, and a status |
| **List of connections** | None | How each one is doing is live. Each row has a switch, except for a connection set up by hand | A list of records, a live status, and a switch on the rows that can be changed |
| **One connection** | All of the form | The ports and canboat's kinds come from the server. A saved value that isn't in a list stays a choice. What is saved depends on how it connected before. One set up by hand can't be edited | Choices from the server, conditions, and [a change to the server](#saving-a-connection) or code for saving |
| **A device behind a connection** | None | When it was last heard is live. Its name is one entry in a list the server saves whole | A live status, and a binding to one entry |
| **Debug logging** | None | The parts of Signal K come from the server and are saved as one line of text. Each switch saves at once, and its state arrives as an event | Choices from the server, saving on each change, and a live value |
| **Units: the default and the presets** | None | Each preset shows a live sample. An imported file can replace a preset | Choices from the server, a list of records, a live status, and a file to import |
| **Source priority** | One switch, for search | It joins three answers from the server, and only the groups someone put in order may be saved | [A change to the server](#source-priority), and a list in order |
| **Server log** | One switch, for search | The log is a live stream | The switch and clearing the log fit. The stream doesn't |
| **Backups** | None | Restoring takes a file, checks it, asks what to restore and shows how far it is | Making a backup fits, as a download with one choice. Restoring doesn't |
| **Home background** | None | The photos are a gallery | The choice of Automatic or None fits. The gallery doesn't |
| **Enabling and disabling security** | The first admin's form | Checking a password, bringing back earlier admins, and waiting for someone to restart the server by hand | Nothing reasonable |
| **Discovered connections** | None | A timed search whose results arrive as events, and fill in the form for a new connection | Nothing reasonable |
| **Access to another Signal K server** | None | It asks another server for access, waits for its answer and keeps a secret | Nothing reasonable |
| **One unit preset** | None | The units to choose from depend on the kind of value. Changing a built-in preset makes a copy | Nothing reasonable |

Two pages have no settings of their own. The boat's page is a menu with signing in, the version and restarting. The first page of Settings holds what belongs to a person or a device, which [One Settings](settings-and-plugin-config.md#deferred-preferences-as-data) defers.

## What to add to the format

In the order that finishes the most pages:

1. **A binding.** Addresses to load from and save to, how fields map to stored values, what to say when saving fails, and which fields wait for a restart. It completes Boat and Data timeouts.
2. **Conditions on the server's answer.** Show, allow or ask only when something is true. With the binding, it completes Network. Security options also need the third addition, and Server features needs its fields from the server.
3. **Choices from the server.** A list of choices read from an address, which keeps a saved value it doesn't have. It completes Security options, all of the connection form but its saving, and most of GPS antennas, History and Debug logging.
4. **A list of records.** List, open, add, change and remove. It covers Users, and most of Devices, Connections and Units.
5. **A status and an action.** A value that is only read and can be live, and a button that calls an address or downloads a file. They finish Data logs, Devices, History, the list of connections and a device's page.

Smaller ones are left for the pages that need them: a side and a sign, generated IDs, saving on each change, and importing a file.

The first three improve pages that are forms already. The last two turn the schema into a small language for whole pages, which web, iOS and Android each have to implement, so they pay off only if all three use them.

## Putting a list in order

The form library this UI uses has an option for this. In `uiSchema`, [`orderable`](https://rjsf-team.github.io/react-jsonschema-form/docs/json-schema/arrays/#orderable-option) says whether the items of an array can be moved, and they can unless it is `false`:

```json
{ "sources": { "ui:options": { "orderable": true } } }
```

- **Plugins' forms get it too.** They use the same option, and the web draws a drag handle for it ([templates.tsx](../../../src/settings/templates.tsx)), which reaches every plugin with a list.
- **A list whose order means nothing says `false`.** GPS antennas is one.
- **The native forms read the same option.** Since it is on by default, a list without it has a handle.
- **Dragging can't be the only way.** Someone using a keyboard or a screen reader needs another way to move an item.

## Where the server has to change

### Source priority

An array in order can draw each group. The rest can't be described: the page joins `/skServer/priorities`, `/skServer/reconciledGroups` and `/skServer/sourceAliases`, and `prioritiesToServer` in [data.ts](../../../src/settings/data.ts) decides which groups to save, so that one Signal K found by itself keeps working as it does. The server would need one list of groups, with the names of their sources, where each group is saved alone. Until then each platform needs code for it.

### Saving a connection

The form for a connection is the largest schema here. What it sends is decided in [connections.ts](../../../src/settings/connections.ts): the defaults that aren't on the form, what to keep when the way it connects changes, and an exception for a gateway without an address. Each platform would need the same rules. They could go if the server [filled in the defaults](../../server-issues.md#a-connections-defaults-are-in-the-admin-ui) itself and kept what a changed connection still needs. [Enabling a connection without sending all of it](../../server-issues.md#a-connection-can-only-be-saved-whole) would make the switch in the list safer.

### What only makes it easier

- **Restarts.** The server [doesn't say which settings wait for one](../../server-issues.md#nothing-says-that-saved-settings-wait-for-a-restart), except for GPS antennas. A keyword in the schema does without it.
- **Users and devices.** Before each change, this UI checks that security isn't waiting to be disabled, since saving then [stops the server from answering](../../server-issues.md#changing-anything-about-security-after-disabling-it-stops-the-server). That check stays in code until the server refuses such a change itself.
- **The only admin.** The server lets someone remove the last admin. The rule against it is this UI's own.

## Not verified

- How much work a native form that draws these schemas would be.
- Whether the Signal K maintainers would accept the changes to the server.
- That the additions are enough. No page has been drawn from a file yet.
