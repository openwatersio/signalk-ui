# What a plugin shouldn't have to build

A plugin exists to know something or do something: read a sensor, fetch a forecast, watch an anchor. Everything around that, such as how it looks at night or where its settings go, is the same job for every plugin, and belongs to the interface showing it. This is the list of those jobs.

It follows from two [principles](philosophy.md#principles): plugins provide and interfaces present, and a plugin declares what it has instead of drawing it. Each entry says what plugins build for themselves today, what the host should give them, and how far that has got. An entry is added whenever a plugin is found building something every plugin needs.

## Light, dark and night colors

- **What plugins build today:** their own color schemes, a switch between them, and sometimes a setting for accent colors. Of 24 webapps on the demo server, 7 read `environment.mode` to follow the boat's day and night setting, and the rest each decide alone. See [the ecosystem research](research/02-signalk-ui-ecosystem.md).
- **Why it's the host's job:** a boat has one answer to "is it night?", and a person has one preference for how the screen looks. A plugin with its own switch is one more place to set it, and one more screen that stays bright at 2 a.m.
- **What the host gives:** anything the host draws, such as a widget, a settings form or a notification, takes the host's colors with no work from the plugin. A plugin drawing its own screen should be told the current look and given the colors to use, so it never asks the person.
- **Where it stands:** forms, widgets and notifications are drawn by this UI and follow its light, dark and night colors. A plugin's own webapp, opened in a frame, is told nothing and keeps its own colors.

## A settings screen

- **What plugins build today:** a custom settings screen that replaces the form the server makes from the plugin's schema. 44 packages in the app store ship one.
- **Why they build it:** mostly not because the generated form was poor. A [survey of all 44](research/10-plugin-settings-screens.md) found 6 that show only what a schema form would. The rest need something a schema can't say: a button that does something, the plugin's current status, or choices that come from the boat. A custom screen replaces the whole form, so a plugin that needs one button rewrites every field.
- **What the host gives:** a settings schema that can say more. The form made from it gains the three things plugins most often left it to get: a status block the plugin publishes, action buttons, and options fetched from the plugin. With those and a few smaller field kinds, 37 of the 44 would need no screen of their own. The survey lists each addition and how many packages it covers.
- **Where it stands:** this UI makes the form from the schema, and still loads a plugin's own settings screen where it ships one. None of the additions exists.

### Counter-examples

Three screens do what no declared form could, and each is a tool more than a settings screen: a database migration and repair console, a container manager, and a console for reviewing what an AI agent may do. These are a case for a plugin having a page or app of its own, not for every plugin drawing its settings. Four more are covered in part, and one of them, a ladder of thresholds dragged against the present level, exists purely for how it shows the setting. The survey describes all seven.

## Running a program in a container

- **What plugins build today:** 11 packages run another program in a container, and each has a panel showing its status and version, with buttons to check for an update and apply it. Nine share one helper library for the panel.
- **Why it's the host's job:** installing, updating and watching what runs on the boat is what Add-ons is for. A person shouldn't learn a second way to update for each add-on that happens to run in a container.
- **What the host gives:** the add-on's page shows the status and version of what it runs, and updates it, the way it does for the add-on itself.
- **Where it stands:** not designed.

## Asking for access

- **What plugins build today:** 4 packages need a token or a permission from the server, and each builds its own way to request one and have the signed-in admin approve it.
- **Why it's the host's job:** granting access is a security decision, and it should look the same and be reviewed in the same place every time.
- **Where it stands:** not designed.

## Translating its settings

- **What plugins build today:** 4 packages show their settings in more than one language, and each built its own translation, since a schema has no way to carry one.
- **Where it stands:** not designed. This UI is in English only.
