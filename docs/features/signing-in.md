# Signing in

A boat with security enabled asks people to sign in, or lets anyone look and asks only those who want to change something. [What each kind of boat shows](../structure.md#signing-in) has the details.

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
