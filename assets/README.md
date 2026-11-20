# Asset ownership

The current Serakki and Mini wordmark masters live only in
[`../.pr/brand/`](../.pr/brand/README.md). Game's asset task stages them as
`/hero.png` and `/mini-hero.png`; Studio stages `/hero.png`. Official projects own
their portable AVIF Hero derivatives.

Each desktop app owns its application-icon master and derivatives:

| App | Master | Window icon | Packaging icon |
| --- | --- | --- | --- |
| Game | [icon-original.png](../@game/assets/icon-original.png) | [icon-512.png](../@game/assets/icon-512.png) | [icon.png](../@game/resources/icon.png) |
| Studio | [icon-original.png](../@studio/assets/icon-original.png) | [icon-512.png](../@studio/assets/icon-512.png) | [icon.png](../@studio/resources/icon.png) |

Their asset tasks stage the window icon at `/icon-512.png`; Electron Builder reads
each app's packaging icon from its own `resources/`.

Web's [media task](../@web/mise.toml) derives `media/favicon.png` from the authored
`project/serakki-web` Icon and social PNG/JPEG exports from the numeric bindings
in [site.json](../@web/site.json). [site/](site/README.md) is an editorial inbox.
