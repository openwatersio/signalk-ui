# Prototype

A clickable design built with shadcn, for trying ideas before building them. It shows the real Signal K catalog from 2026-12-20 and doesn't connect to a server.

It covers adding an extension: the first page, categories, search, and the page for one extension. The Install button and the other menu items don't do anything. Screenshots load from the internet.

```sh
npm install
npm run dev
```

`npm run build` makes a single file, `dist/index.html`, that opens without a server. Add `?theme=light`, `?theme=dark` or `?theme=night` before the `#` to pick a look.

`npm run data -- available.json` rebuilds the catalog from a saved `/skServer/appstore/available` response and the [starter set](../../docs/starter-set.md).
