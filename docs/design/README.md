# Design guidelines

Rules for how every screen is laid out and worded, on the web, iOS and Android, to check a screen against before it ships. Each platform has a page of its own for what a screen has to get right there:

- [Web](web.md)
- [iOS](ios.md)
- [Android](android.md)

[How it looks](look.md) covers the references, the visual direction and the choice of design system.

A rule that holds everywhere goes on this page. One that holds on a single platform goes on that platform's page, which also decides how a shared rule looks there. [The design on web, iOS and Android](../native/design-system.md) says what each part of the web UI becomes in the apps.

Each rule is a pattern that holds everywhere, with an example of where it applies. When feedback on one screen shows a gap, the rule it belongs to is sharpened, or a new one is added when it fits none. A rule that names a single screen is not finished.

## Show the thing

- **Nothing is told by color alone.** At night every color is a red, and some people never tell red from amber. An alert, a warning, an alarm and an emergency each have a shape, the same one in Notifications, on a widget and on a value in the panel of a phone. A thing with several values has one mark, in its corner, for the most serious of them. A mark takes its room from words and never from a number, so the number doesn't shrink or move to make way for it. A screen reader says the level in words.
- **A limit shows when it is crossed, and not before.** A current value in an alarm zone takes the zone's color, and so does the bar or dial that shows it. While all is well, neither says where the zones are. Someone who wants to know sooner moves the limit, so a mark that is always there is noise.
- **A choice between things that look different is made from pictures of them.** Someone picking a widget, a size, a background or a layout sees each option drawn as it will appear, with real or sample content. Words alone are for choices that have no look, such as a unit.
- **A picture of a choice shows what sets it apart.** Two options that share an icon are told apart by where the thing goes and how much room it takes, so an app that fills part of a dashboard is drawn as a pane among its others. The mark on the chosen one goes around its picture, and every name sits in the same place under its own.
- **A preview stays in view while its settings change.** What is being configured is pinned above the form that configures it, and follows every change as it is made.
- **Variations are shown side by side with one selected.** Where a thing comes in a few forms, all of them are drawn together and touching one chooses it. A separate control that names the forms is not needed.

## Use of space

- **What it is goes on the left, what to do about it on the right.** Labels and descriptions start each row. Values, controls and buttons end it, so they line up down the page.
- **A line separates one thing from the next.** Rows that each stand alone have a line between them. The parts of one thing, such as a request and its choices, are held together by spacing.
- **Where people arrange things themselves, they decide the layout.** The app suggests a starting point and never a fixed arrangement. Nothing they didn't touch moves, except to make way, and no space is held for something that isn't there.

## Repeated things match

- **The same control is the same everywhere.** A switch is one switch, with one size, shape and color, on a settings page and on a widget, and so is a button, a checkbox, a slider and a field. A place that needs one uses the one there is. Where that one falls short it is changed for every place, and a second one is never drawn beside it.
- **Items in a grid or list are the same size.** Every cell holds the same shape, whatever it stands for. Where the things themselves differ in size, each is drawn at a size they all share.
- **Text in the same place is the same length.** Descriptions, labels and names that repeat down a list or across a grid take the same number of lines. One that runs longer than its neighbors is rewritten, not wrapped.
- **What is the same on every row is left out.** An icon earns its place in a list by telling the rows apart. One that every row would have, such as a boat beside each boat, takes room from what does.
- **Things a person could confuse show what tells them apart.** Boats go by their names, and only two that share a name show their addresses. Detail that tells nothing apart is noise.
- **The same value keeps its size as it changes.** A number does not grow or shrink as its digits come and go. Sizes are set for the longest value expected, and digits are tabular. Where a number does outgrow that, it gets smaller at once, so it is never wider than its place, and stays smaller for half a minute after it is short again, so a value near where it gains a digit holds one size. Numbers sized together are held together. Growing back is eased and never a jump, except for someone who asked for less motion.
- **Things that matter equally are the same size.** Numbers side by side share one size, the largest that fits all of them, so a longer word or unit beside one doesn't make it look less important. Only the thing meant to be seen first is larger.
- **One rule decides what every instance shows.** Where the same kind of thing appears several times on a screen, what each shows follows from one rule a person could guess, such as "the longest name that fits". Two neighbors never differ for a reason that can't be seen.
- **A label is plainly nearer what it names than anything else.** Between two columns of labels and values, the gap is wide enough that no label looks like it belongs to the value before it.
- **Words on one line stand on one line.** A label, its number and its unit share a baseline, whatever their sizes. Where they don't fit on one line, the label and unit go under the number together.
- **Space is as even as the things it separates.** Things side by side have the same gap between every two of them. Nothing touches the edge of the screen, the menu, or the thing beside it, unless everything does: with no space at all, corners are square and a thin line is what separates. The gap on one side of a control matches the gap on the other, and controls of a kind keep the same gap wherever they appear. Gaps come from the spacing scale, not from a number chosen for one spot. What is in a box is as far from its bottom as from its top, so an optional part that isn't there, such as a line under a title, takes its gap with it.

## Words

- **A screen that asks for one decision is a title and its buttons.** The title says what the screen does, "Connect to Wren", and the buttons are the answers. No question introduces them, and nothing under a button explains it. A button that seems to need explaining gets a better name. A line of text is for something that went wrong, as in "An admin denied the request."
- **Buttons look as likely as they are.** Choices that are equally good look the same, as Request access and Sign in with a password do. The way past the screen is a plain link: allowed, and not what the screen steers toward.
- **Every sentence has to earn its place.** Before a screen ships, each line on it is taken away in turn. It comes back only if someone would then do the wrong thing or be stuck.
- **Names are what a person would say.** "Apparent wind speed", not "Wind › Speed apparent". A name is built from how the data is organized only when the result reads as speech.
- **Names come from rules, not lists.** A name or abbreviation for every value is made by a rule that also covers values nobody has seen yet. A list is kept only for what a rule can't produce, such as the abbreviations sailors already know.
- **Short forms are used where the full one doesn't fit, and nowhere else.** An abbreviation saves room. Where there is room, the whole word is clearer.
- **A description says what the reader is choosing or what will happen, and says it first.** "Which source to prefer when several report the same data", not how Signal K goes through a list. How it works inside is left out, unless someone needs it to act.
- **A direction is shown by pointing.** A wind or rudder angle has a chevron on the side it is on, where the data has a minus sign for port. So do heel, leeway, rate of turn and cross track error. Magnetic variation has E or W after it, as on a chart. Pitch and yaw keep their signs, and a heading or course is only a number. Wind and rudder angles, and the roll of a value in parts, are built. The rest still have a sign or a number alone. The chevron has the number's color: blue is for what can be tapped, and red is for what is wrong. A screen reader says the side. A sign people do say stays, as in a temperature below zero, and what someone types keeps the form it is stored in.
- **A mark beside a number is centered on the number.** A chevron or icon in a line of text lines up with the middle of the digits, not with the line they stand on, at every text size.
- **An angle is drawn at its own size.** A rudder that turns 35° either way is an arc of 70°, not a full dial, and its zero is where it is on the boat.
- **Courses, headings and bearings are whole degrees by default.** Someone who wants decimals sets them for the value or on one widget.
- **A heading names what is under it, never what it isn't.** "Other", "More" or "Something else" says only that something came before. When no name fits, the group usually needs no heading: a form under a list of choices is plainly a form.
- **On the first page of Settings each group has a heading, even with one row in it.** A group without one looks like part of the group above, and only the headings can be read at a glance. They are Server, Appearance, Preferences and Sound.
- **Text never repeats what is next to it.** A line under a title, label or button adds something, or isn't there. Under "Restarting Signal K…" that is what to do if it takes too long, and until then nothing. What the page will do by itself, such as carry on afterwards, goes without saying.
- **Places are named from where the reader is.** "This" and "here" mean the phone or tablet they hold. The server's machine is "the computer Signal K runs on".
- **Text does not break at random.** A label stays on one line, or breaks where a reader would pause. Where it can't fit, it gets a shorter form before it is cut off, and the cut leaves the part that tells it from the ones beside it where that is known, such as the end of a tank's name: "Fresh wa… 2".

### Naming actions and things

Check every button, menu item, field and page name against these.

- **An action is named with the standard verb for it.** Use the word other software uses for the same decision: Approve and Deny, Add and Remove, Save and Cancel, Enable and Disable. "Let in" and "Turn down" make someone stop and work out what will happen. Plain words are for explaining an action, not for renaming it.
- **The verb says what happens, on its own.** Someone who reads only the button knows the result. A verb that could mean something else, as "turn down" could mean volume, is the wrong one. Where the verb alone isn't clear, it gets its object: "Remove device".
- **Opposite actions are a pair.** The two answers to one question are the same kind of word and about the same length, so each explains the other.
- **No line holds one word.** A sentence that wraps is broken so its last line has company. Every paragraph is set that way, so no screen has to ask for it. The lines of a heading are about the same length, since a heading is short and one long line over one word looks like a mistake.
- **One word for one thing, everywhere.** The button, what the page says after it, the help text, the docs and the native apps use the same word. "Approve" leads to "Approved", and a device that was denied is told it was denied.
- **Signal K's own word is used when it has one.** A plugin is a plugin, as it is in the stock admin UI, the docs and the forums, so what someone reads there helps here. It is installed, not added. A word of our own is for what Signal K has no name for.
- **What can be off is Enabled or Disabled.** The stock admin UI says so for plugins, connections and security, so everything does here: "Enabled" by the switch, "Disabled" in a list, "Enable" and "Disable" on a button. "Turned on" and "Off" aren't used for the same thing. A choice of how something is shown can still be On or Off.
- **What someone arranges is a dashboard.** Home is the first, and "Add a dashboard" makes another. A page is any screen of ours, such as Data or a plugin's settings.
- **Plugins is the page, and the word for anything from the store.** One with a screen is an app wherever someone opens it, so Home has apps and offers to install one. A list or count of both says "plugins". The page of a single one doesn't say which it is: "No settings", not "This plugin has no settings". "Plugins and apps" is for where someone could think apps were left out, as in Backups, and for the settings that keep the two apart.
- **The choice that follows a setting made elsewhere is called Default.** A menu that can override something set in one place for everything names the choice that leaves it alone "Default", first in the list. A phrase such as "Same as everywhere" makes someone work out what it is the same as.
- **A page or field has the usual label for what it holds.** One or two words, such as "Permission" or "Expiration", not a sentence or a question. The text under it does the explaining.
- **A choice makes sense without its label.** The eye lands on the control first, so what is chosen says the whole thing: "Never expires", not "Never".
- **A status that something failed names what failed.** "Update failed", not "Couldn't update it" or "Not updated". The page or row it is on already says what "it" is.
- **What opens to more detail is named for what is in it.** A fold or link is one or two words, such as "Details", "Raw data" or "What's new". It is not an instruction to show something, since the arrow or the row already says that it opens. "Details" is the name when the line above says what the detail is about, as after "Update failed." The same fold keeps its name however things turned out.
- **Read it out of context.** A name has to make sense in search results, to a screen reader and in translation. Idioms, jokes and phrasal verbs with several meanings fail all three.
- **Icons alone are for answers that repeat down a list of short rows.** They take the same place and look on every row, and carry their name for a screen reader. Where there is room, the icon has its word beside it.

## Forms

- **A form looks like the settings around it.** It has the same grouped rows, and labels and controls in the same places.
- **Something that can't change can still be edited, into a new one.** Rather than a button to make a copy first, the page opens ready to edit, and saving makes the new thing. Saving asks for the new name, empty, rather than suggest one such as "X copy" that says nothing.
- **A menu doesn't end with a divider.** A divider goes between groups of items, never after the last one.
- **The data's own settings are the defaults.** What a value's metadata already says, such as its unit, range and name, is not asked again. A form asks only for what can't be known.
- **Never ignore what Signal K has stored for a value.** Its unit, decimals, range, name and limits are someone's choice, so every screen follows them. Our own defaults fill only what nobody has set. The one thing that wins over stored metadata is a setting someone made on one widget, for that widget. The one exception is an emergency, which sounds even where its sound is disabled, as the [notifications spec](../specs/notifications.md#where-each-priority-starts) says.
- **A part of a value has the unit people prefer for its kind.** The drift of a current is a speed, so it is in knots for someone who sees speeds in knots. Signal K gives a part only the unit it is stored in, and that is shown where nothing says another.
- **A choice someone can also answer in their own words is one field.** It opens the same list, and typing in it writes over the choice. A "Custom" option that adds a second field is one answer in two places.
- **Say only what someone can act on.** A field isn't marked as required. One that is left empty says what to enter, under the field, when someone leaves it or saves the form, and a screen reader is told that it's required from the start.
- **Rarely changed options are out of the way.** They sit in a section that is closed until someone wants it, and that opens by itself when one of them is already set.
- **What was asked for is a starting point.** When someone answers a request, what it asks for is already chosen, and every other answer they are allowed to give is in view beside it.
- **One sign per action.** A control is not labeled twice.

## Moving around

- **Seldom used actions are in the More menu.** The page bar has room only for what people do on most visits. An action earns a button there by how often it's used, not by how much it does. It goes in the menu even when nothing else is there. The way out of an unusual state is the exception: while something is paused, unsaved or filtered, the control that ends it is in plain view, as an ordinary button in the bar.
- **What someone just did isn't announced to them.** They know they paused, filtered or sorted. The page shows it through the control that undoes it, without a banner, a stronger color or anything else on the page moving. The loudest thing on a page is what needs someone, never a state they chose.
- **A page has something to do on it.** A screen that only repeats what the choice that led to it already shows isn't worth opening. What helps someone choose, such as a sample of each option, goes in the choice itself.
- **What changes things for everyone is in Settings.** In Settings, what is the boat's is behind the boat's row, and the first page holds each person's and device's own choices, with enough of each option shown to choose. Changing what everyone shares, such as the presets and the default, happens on the boat's pages, and the first page links admins there. A choice that has a default offers "Default" first, with what it is now.
- **Settings show where people land.** A page has its settings on it, not a row that only leads to a few of them. A row of its own is for something that needs a page, such as the boat.
- **Ways out of the UI are in the More menu.** Help and the standard admin UI are there on every page of Settings, after the page's own items. The page itself holds only what it is for.
- **What acts on the whole of a section is in the More menu of all its pages.** On the web, Restart Signal K is in the menu on every page of Settings, so it is at hand wherever a change was made. It is also a row at the end of the boat's page, so searching Settings leads to it as to any setting.
- **A thing has one home.** Something that waits for an answer is in Notifications and answered there, and what it leaves behind is in Settings. A second page for the same thing is one more place to look.
- **An address that shipped in a release keeps working.** When a page or a setting moves, its old address opens it where it is now, with the rest of the address and any search kept. Someone may have bookmarked it, written it down or set a display to open on it. Version 0.1.0 is the first release, and an address that was never in one can change freely.
- **A thing is changed where it stands.** While something is being edited, its own name becomes a field and its own picture opens the pictures to choose from, each looking like the control it is. Nothing moves when editing starts. A menu or a separate sheet is for what has no place on the page, such as moving or removing. Things that are arranged together, as the dashboards in the main menu are, have one list where each is named, ordered and removed, because a phone's bar has no room for a field.
- **Every way of moving a device has does the same thing.** Where a finger swipes, two fingers on a trackpad scroll, a wheel turns, and the arrow keys step. Someone who knows the gesture on one device finds it on the next.
- **Controls that float over a page have room of their own.** Anything laid over a page stands in space kept for it, and never on top of what the page shows. Each is as clear of the screen's edge and the menu as of the page.
- **Places go by their names.** Everywhere someone can go is in the main menu with its icon and name, on every size of screen. What doesn't fit is behind More, by name too. Marks that only count, such as dots, and controls that only step to the next thing are left out, since each thing can be chosen by name.
- **A button on a corner is on the corner of what shows.** Where a thing has an invisible area around it, as an app's icon has, the button is on the icon and not on the area.
- **What can be dragged says so.** While things are being arranged, each has a handle or a corner that shows, and nothing has to be guessed.
- **What was just made is shown at once.** The page and the menu go to it while it is still being named, and Cancel goes back.
- **A menu that opens upward is in order from its button.** What comes next is at the bottom, nearest to the finger that opened it, and what is used least is at the top. A line parts one kind of thing from another.
- **A place has one way in.** A dashboard is reached from the main menu, on a phone as on a laptop, and has no tab, dot or swipe besides. [The main menu](../specs/navigation.md) has what is in it and in what order, and the [roadmap](../ROADMAP.md#the-main-menu-in-order) has when.
- **Settings is in the menu for everyone.** What differs from one person to the next is what is in it.
- **Notifications is always in sight, in one place.** It is in the main menu with a count of what is waiting, on every page. On a phone its tab never goes into More, whatever else is in the bar. An open app is the exception: where it has the screen to itself, an alarm shows over it, and Notifications is in its "…" menu with the count.
- **An open app gets the screen.** Someone looking at a chart wants all of it they can have, so on a phone one bar of ours is over it and nothing is under it or beside it. What is needed less often than the chart goes in that bar's menu, where two touches reach it.
- **What is on every page never moves.** A page's own bar holds only what belongs to that page, so its buttons can differ from one page to the next. Something every page needs is in the main menu, where it stays in place when the page changes.
- **A default is whole.** Something that has a name before anyone names it has its picture too. Things of a kind look alike whether or not someone has set them up, so the one nobody touched doesn't look unfinished beside the rest.
- **A new screen starts with an example of what it can hold.** Where someone can add and arrange things, the screen nobody has touched already holds a few useful ones, made the same way as any they would add. They show what the screen is for and that it can be changed, and they are removed like anything else. Nothing fixed sits beside them doing the same job.
- **The first screens ask one thing each.** Finding a boat, choosing it and getting into it are three pages, in the words of someone standing on a boat: its name and its Wi-Fi, not servers and addresses. An address is a link away for whoever has one.
- **Permission is asked for after a tap that needs it.** The page before the system's question makes plain what is about to happen, so the question isn't the first thing someone sees.
- **A search that finds nothing says so.** After a few seconds the page stops spinning, says what to check and offers to try again.
- **There is something to try with nothing of your own.** A new install of an app that needs a boat already has one to look at, named as a demo. It never opens, connects or makes a sound unless someone chooses it, and it is a link below the way to a real boat. The link is beside every search for a boat, for as long as the app is installed: having a boat of one's own, or having removed the example, doesn't take it away. After it is removed the link brings back a fresh one, and opening it changes nothing about anyone's own boats.
- **What applies everywhere applies here.** A screen that is special in how it is filled still takes the ordinary actions. If Add works on one dashboard it works on every one, and a control is not disabled to protect a rule the person never sees.
- **One way in for one kind of job.** Everything of a kind is added from one place, with a choice inside it, not from a menu that leads to a different sheet for each. An Add button that would open a menu of one or two items does the thing itself.
- **Only what changes moves.** Going from one dashboard or tab to another moves the new one in and nothing else. The menu and the tabs stay where they are though one has a button another lacks, and the one being left doesn't stir.
- **A control sits beside what it acts on.** A dashboard's name and icon are changed in its heading and its order in the menu, and what changes found widgets is under them. A menu that gathers them in one corner is the last resort, except for what is seldom used.
- **Every way in is offered at once.** A boat that isn't open to everyone has one page with Request access and Sign in with a password as equals, then a link to continue without signing in where the boat allows it. A choice the server doesn't offer is left out, and a boat that anyone may change is opened without asking. It is asked once, and the boat's page in Settings keeps the other ways in.
- **Waiting holds nobody up.** A page that waits for someone else says who has to do what and where, and its main button goes on with whatever is possible meanwhile. Back stops the wait and returns to the choices. Someone who only came to see how it stands leaves it as it is.
- **Waiting can be seen and ended.** Something sent for an answer has a row in Notifications until the answer comes, which opens it and can cancel it. It isn't counted, since nobody here has to act. A yes takes effect where the person is. A no says so and offers to ask again.
- **Every step has a way back.** A flow of several steps lets someone return to the step before without losing the rest, and close from any step.
- **What a decision depends on is in view before the buttons.** The choices come first and the buttons that act on them come last, with nothing hidden behind a press.

## Toasts

- **A toast says what someone would want to know now and might not be looking at.** That is something that has just arrived, or a result they wouldn't expect. What is in view on the page gets none. What was already there gets one only if it still needs an answer.
- **When something worked, nothing pops up.** People assume that what they did worked, and the page changing is the sign: the row is gone, the switch has moved, the Save button has left. A message is for a result they wouldn't expect: it failed, only part of it worked, it needs something more such as a restart, or it did more than they asked. So a form that saved says nothing.
- **To tell whether a message is right, look at the page after it worked.** If anything there changed because of it, say nothing. If nothing changed at all, and someone would wonder whether it did anything, say it in a word or two: something was copied, or a check for updates, which often finds none, is over. If the change isn't clear enough to go without a message, make the change clearer.
- **What needs an answer stays, and the rest leaves by itself.** Alarms, emergencies and access requests stay, since someone or something is waiting on the answer. An update, a failed plugin or a plugin to set up leaves. One that stays goes when the thing is dealt with anywhere. Until then it comes back when the app opens, or when someone leaves Notifications without having closed it.
- **A toast has one way to do each thing, and it's clear what each does.** An alarm has Silence, which stops the sound, and Acknowledge, which takes the toast away, and both are for everyone. It has no x, because nobody could tell which of the two an x would be. It also shows in one place, with its answers on it, and never in a bar as well.
- **Any other toast can be closed.** One that stays is then hidden on that screen until the app is opened again, it becomes more urgent, or it is raised again, as it is when Signal K restarts.
- **A toast holds its answers only when one press is the whole answer.** Acknowledging an alarm is. An access request needs a permission, and a device's needs an expiration too, so its toast has no Approve or Deny. Touching it opens the request with its choices in view.
- **A toast is never the only place.** Whatever it says about something that waits is also on a page, and touching the toast leads there. Closing it changes nothing.
- **Its buttons are icons at the end of the message** when there is no room for words, each with its name for a screen reader and on hover. An icon is one people know from elsewhere, such as a bell with a slash.
- **A sound says how much it wants, and is one people would like to hear.** More urgent means more music: more notes, less rest, a low part. It is never harsh, since whoever hears it may have enough to deal with.
- **Several at once share a toast.** It shows the most urgent and how many more there are. There are two at most, one that stays and one that leaves, so toasts never cover the page.
- **A toast covers no page's title and none of its bar's buttons.** At every width it is in the middle, just under the page's large title, and stays there while the page scrolls. Where the title is in the bar, as over an open app, it is just under the bar. It goes below the More menu while that is open. A title that takes more than about a third of the screen is partly covered, since an alarm has to be in view. On a wide screen a toast isn't put beside the title, since a page's tabs are in the middle of the bar. Over the page to sign in again it is at the top edge, above the title.
- **What the interface knows to be urgent is never covered.** An alarm sits over dialogs and over passing messages such as "Couldn't save", and can be answered from there. Over the page that asks someone to sign in again, where anyone may be looking, it says only that there is an alarm, and has only the answers that work without signing in. An app that fills the screen leaves full screen when an alarm or emergency arrives. Someone who is signed out of a boat that isn't open to everyone sees no alarms, since Signal K sends them none.

## What the whole server waits for

- **It has a bar on every page, with its button.** A restart isn't tied to one page or one thing, and the same press deals with it from anywhere. The bar names what is waiting, and how many more when there are too many to name. It stays until it's done, and is only for those who can do it. It can't be closed, so it is slim enough to leave until there's a good time: what it names takes two lines at most, on a wide screen as on a phone.
- **Nothing asks for what can't be done yet.** A bar, toast or button that calls for something shows when someone can do it, not before with its button grayed out. While updates are still installing there is no bar asking for a restart, since a restart would cut them off. How far they are is on their own page. A button that belongs to a form someone is filling in can stay in view until the form is ready.
- **It's offered once.** What has the bar gets no toast, no row in Notifications and no button of its own on a page, though a page may still say that what it shows waits for it. A toast has a button only when it answers the one thing the toast is about.
- **The phone apps have a row instead.** It is the first of Signal K's own in Notifications, follows the same rules, and counts on the badge that every page shows.
- **It stays where there is no button to give.** With security disabled, Signal K refuses to restart itself. The bar is still there, without its button, and says to restart it by hand.

## Surfaces

- **Text is readable over whatever is behind it.** A surface that opens over other content, such as a menu over a form or a form over a photo, is opaque enough that nothing behind shows through its words.
- **Every part can be seen in every look.** A thing is checked in the light, dark and night looks, and over Home's photo in each, before it ships. Over the photo the page's own color is clear, so nothing is drawn in that color alone, such as the thumb of a switch.
- **A control answers a touch at once.** It moves when it is touched and shows that it is still waiting by being fainter, with no outline or mark of its own for that. If the change doesn't happen it goes back and says why.
- **What is on is Signal K's blue, with a light thumb,** in every look that has a light color, as a phone's own switch is.
- **What is open on top takes the next click or tap outside it.** That closes it and does nothing else, so with a list of choices open over a form, a press beside the list leaves the form as it is and open. The next press goes to the form. This holds for a select, a menu and a popover, over a page, a sheet or a dialog. An alarm's toast is in front of all of them, and can still be answered.
