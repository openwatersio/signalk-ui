# Signing in

A boat with security enabled asks people to sign in, or lets anyone look and asks only those who want to change something. [What each kind of boat shows](../structure.md#signing-in) has the details.

## The first admin

Signal K's Docker image starts with security enabled and no users. The UI then asks whoever opens it to create an admin account, signs them in, and goes on to the page they opened. They choose whether anyone can view data on the Security page afterwards, because Signal K [drops that choice](../server-issues.md#the-first-admins-choice-to-let-anyone-view-data-is-dropped) here. Single sign-on is offered once someone has an account, because before that it [could leave the boat without one](../server-issues.md#single-sign-on-can-leave-a-new-server-without-an-admin).

From an internet address, Signal K also asks for the setup code it printed when it started. It is in the service's or the container's output, such as `journalctl` or `docker logs`, and not in the server log that the UI shows. The boat's own network and VPNs such as Tailscale don't need it. The Security page asks for it in the same way when security is disabled.

## Requesting an account

Someone without an account can ask for one from the sign-in page, where Security, on the boat's page in Settings, lets people request accounts. They pick a username and password.

<img src="../screenshots/request-account.png" alt="Requesting an account with a username and password" width="800">

The page then waits until an admin answers in [Notifications](notifications.md), and signs them in. The admin picks what they may do.

- If an admin says no, the page says so and offers to ask again. It does the same when Signal K has forgotten the request, which happens after an hour or more, or when it restarts.
- Someone who closes the page can sign in as usual once they are approved.
- **Cancel** stops the wait. The admins still see the request, because Signal K can't take one back.
- A username that someone has, or that has a slash in it, is refused with the reason.

## When a sign-in ends

A sign-in can end while someone is changing settings. The sign-in page then covers the page they were on, and what they entered is still there once they sign in again.
