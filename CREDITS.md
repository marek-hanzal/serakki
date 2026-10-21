# Credits

Serakki is created and directed by Marek Hanzal, with inspiration from Šárka
Hanušová. These people, tools, and projects have helped make it possible.

## Art, music, and sound

- **Game artwork:** created with [OpenAI GPT Images](https://openai.com/). The approved application icon and its resized variants are documented in [`assets/README.md`](assets/README.md).
- **Music:** created with [Suno](https://suno.com/). The tracks used by the official game live in [`game/serakki/music/`](game/serakki/music/).
- **Sound effects:** selected effects come from [Mixkit](https://mixkit.co/free-sound-effects/) and [Kenney](https://kenney.nl/assets). Their terms remain separate from Serakki's license: [Mixkit Sound Effects Free License](https://mixkit.co/license/modal/sfxFree/) and [Kenney's asset licensing information](https://kenney.nl/support). Effect files and display titles are in [`game/serakki/sfx/`](game/serakki/sfx/).

## Software and development

- **A huge shoutout to [Effect](https://effect.website/).** Serakki is built on it from end to end. Its approach to effects, errors, resources, and composition is what makes a project of this size possible to build and maintain sanely.
- **[PixiJS](https://pixijs.com/)** powers the Board's rendering and brings Serakki's world to life on screen.
- **Development assistance:** OpenAI's GPT models, including GPT-5.4, GPT-5.5, GPT-5.6, GPT-6, and Astra.
- **Graph Engine:** [DataScript](https://github.com/tonsky/datascript) by Nikita Prokopov and contributors. The bundled version's [notice](public/licenses/DataScript-NOTICE.txt) and [Eclipse Public License 1.0](public/licenses/DataScript-EPL-1.0.txt) accompany the app.
- **Other application foundations and interface tools:** [Electron](https://www.electronjs.org/), [React](https://react.dev/), [TanStack](https://tanstack.com/), and [Lucide](https://lucide.dev/), among others. [`package.json`](package.json) and the lockfile record the actual dependency set and versions; each dependency keeps its own license.

The build-generated [third-party software licenses and notices](https://serakki.dev/licenses/THIRD-PARTY-NOTICES.txt)
are available from the website's Credits page and in desktop `licenses/` resources.
The report includes the installed production dependency trees, including worker,
server and desktop components; some listed components are used only during build
or in another Serakki distribution. Static notices live in [`public/licenses/`](public/licenses/).

Credits are thanks and source references, not a transfer of rights or a
replacement for any third-party license. Serakki's own terms are in [`LICENSE`](LICENSE).
