# Contributing

[README.md](README.md) covers setting up, running and testing. This page covers what a pull request needs.

## Pull requests

Run `npm run check`, `npm test` and `npx playwright test` before opening one, and say in the description what ran.

### Design

A change to what people see or touch follows the [design guidelines](docs/design.md). Feedback on a screen goes back into them as a rule that holds everywhere: sharpen the rule it belongs to, or add one when it fits none, in the same pull request as the fix.

### Screenshots

A pull request that notably changes what people see or touch includes screenshots of it in the description. A reviewer should be able to judge the change without checking out the branch.

- Show each new or changed screen and state, such as empty, loading, failed and editing, not only the one that looks best.
- Show it at phone width and at tablet or laptop width when the layout differs between them.
- Show dark or night mode when the change touches color.
- Put a before and an after side by side when the change alters something that already exists.
- Use a short recording in place of a screenshot for motion, dragging or a sequence of steps.
- Take them from the branch as it stands, and replace them when later commits change what they show.

Changes nobody would notice by looking, such as a refactor, a test or a one-pixel fix, don't need one. When unsure, include one.
