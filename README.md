# Astromeleon

[![npm](https://img.shields.io/npm/v/astromeleon)](https://www.npmjs.com/package/astromeleon)

A WordPress-style visual admin for any [Astro](https://astro.build) site. Your client edits the real
page, drags in blocks and publishes. There is no database: content lives in your repository as JSON
and Markdown.

**Documentation:** [English](https://docs.bbxtudios.com/en/astromeleon/) ·
[Castellano](https://docs.bbxtudios.com/astromeleon/)

![Editing a climbing gym's home page: block list on the left, the real page in the middle, the fields of the selected block on the right](.github/images/editor-magnesia.webp)

The same package in another site, with that site's own brand and blocks:

![Editing a design studio's home page in an admin with different colours and menu](.github/images/editor-nova.webp)

- **A different admin for every site.** Brand, colours, menu, editors and custom screens live in the
  site's `src/cms/` folder. You never modify the package.
- **Built to work with AI agents.** The package ships with `llms.txt`, a guide agents follow to build
  the site and leave it ready for the client.
- **You can remove it.** No `.astro` file imports `astromeleon`. Uninstall it and the site still builds
  and looks the same.

The admin interface and the command output are in Spanish for now.

## Install

```bash
npm install astromeleon
npx astromeleon init --pages   # existing site: npx astromeleon init
npx astro dev                  # then open http://localhost:4321/admin
```

The admin opens at `/admin`. Bots try that address on every site, so you can pick another one, or get a
random eight-character one with `npx astromeleon admin-path auto`. Nothing on the public pages gives it away.

It supports Astro 5, 6 and 7, and has been thoroughly tested with Astro 7.

Without npm: download the `.tgz` from [Releases](https://github.com/bbxtudios/astromeleon/releases) and
run `npm install ./astromeleon-<version>.tgz`.

## What's in this repository

| Folder | Contents |
| --- | --- |
| [`packages/astromeleon`](packages/astromeleon) | The package published on npm |
| [`apps/magnesia`](apps/magnesia) | Example: a climbing gym with its own editor and screen |
| [`apps/playground`](apps/playground) | Example: an existing site adapted to the admin, with a blog |

To try the examples you need Node 22.12 or later and [pnpm](https://pnpm.io):

```bash
pnpm install
pnpm demo
```

On Windows you can also open `iniciar-local.bat`.

## License

[MIT](LICENSE). WordPress is a trademark of the WordPress Foundation; Astromeleon is not affiliated with
or endorsed by it.
