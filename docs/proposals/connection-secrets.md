# A connection's token or password when its address changes

What should happen to the authentication token of another Signal K server, or the password of a gateway, when someone changes where the connection goes?

**Status: a proposal, as of 2027-01-02, for the web and both apps.** [What is left to decide](#to-decide) is at the end.

## What happens today

The form keeps the token, shows it as dots, and Save sends it to the new address. Nothing on the page says so. Signal K then connects and sends the token there by itself.

Each of these was done in the web UI against signalk-server 2.39.0. For the first two, a second server of the same version stood behind a relay that recorded what arrived:

| Change, then Save | What is saved | What the other end received |
| --- | --- | --- |
| The network port, to the second server's | The first server's token | The first server's token, in `Authorization` headers |
| Connection method, from Secure WebSocket to WebSocket, and the port | The same token | The same token, readable on the network |
| Accept a self-signed certificate, turned on | The same token | Not tried |
| The address of a Maretron IPG100 | The same password | Not tried. Signal K's driver sends it unencrypted |

A token works for anyone who has it until it expires or an admin of the server that gave it takes it away. Some can write.

The standard admin UI also keeps the token when the address changes.

## The proposal

**A saved token or password stays with the place it was saved for.** When the address, the network port, the connection method or the certificate setting is no longer what was saved, the form empties it. The person sees an empty Authentication token before they save, and nothing is sent that they didn't enter for the new place.

- **Going back brings it back.** With all four as they were saved, the form has the saved token again. Typing in the wrong field and undoing it costs nothing.
- **What someone typed stays.** A token that isn't the saved one was entered during this edit, so it is kept whichever field is filled in first.
- **Nothing else empties it.** The name, Enabled, Keep a data log and Remote boat don't change where it goes.
- **A new connection isn't affected.** It has no saved token.
- **After saving, Request access is there as usual,** and asks the new address for a token of its own. Until then it is left out, where today it is there and can't be pressed. Otherwise it would appear above the address while someone types there, and push the field down.
- **An emptied token is always saved as empty.** Signal K keeps a token that a save leaves out. The page can have yet to read one that was just approved, so the save says that there is none whenever the connection goes somewhere else.

No new words are needed. Authentication token, Request access and Password are what the form says now.

The cost falls on someone whose other server only got a new IP address. They have to enter the token again or request access again, and someone has to approve it. Until then, a server that needs a login refuses the connection.

### Two people at once

The apps refuse a save when someone else changed the connection meanwhile, say "The connection has changed." and empty a token or password that one person entered and the other redirected. That rule stays. It covers a change that comes from elsewhere, and this one covers a change in the form itself.

## Other ways

| | For | Against |
| --- | --- | --- |
| **Empty it** (recommended) | Seen before saving, can be undone, needs no new words | A server with a new IP address has to give access again |
| **Ask when saving** | A server with a new IP address keeps its token after one more click | Needs a dialog with new words on three platforms, about something most people can't judge |
| **Empty it only when encryption is lost or the certificate is no longer checked** | A new IP address costs nothing | A mistyped or reused address still gets the token |
| **Keep it, as today** | Matches the standard admin UI | Gives one server's access to another without saying so |

## What changes in the shared cases

The cases are in `test/contract/connection-settings.json`, which the web and both apps run. That file comes with the apps' form for a connection, and isn't on `main` yet.

**In `toServer`**, which has what saving a form sends, one case changes. "keeps the access another server gave" goes from Secure WebSocket to WebSocket and expects the token to go along. It becomes a connection that changes its Remote boat and keeps its token. `toServer` keeps sending the token that the form holds, because one entered for the new address has to be saved. One case is new: another address, with no token in the form or in the saved connection, sends an empty token.

**In `choose`**, which has the form before and after a change, a change can be to any setting, where today it is the type or the connection method. These are new:

| Case | Token or password afterwards |
| --- | --- |
| Another address | Empty |
| Another network port | Empty |
| Secure WebSocket to WebSocket | Empty |
| Another certificate setting | Empty |
| Back to everything that was saved | The saved one |
| Another address, after a different token was entered | The one entered |
| Another name or Remote boat | The saved one |
| Another address for a Maretron IPG100 | Password empty |

"clears the access that was taken away, which the server keeps when it is left out" already covers saving the empty token. "a saved connection keeps what the form doesn't show" stays as it is, since its token isn't a saved one.

The cases, the web and both apps change in one pull request, or the apps follow when they next copy the cases.

## To decide

1. **Empty the token when the connection goes somewhere else?** Recommended: yes, for all four settings.
2. **The same for a gateway's password?** Recommended: yes. One rule is easier to keep on three platforms, and the apps' rule for two people already treats them alike.
