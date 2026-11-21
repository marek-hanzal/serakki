# Credits

Serakki is created and directed by Marek Hanzal, with inspiration from Šárka
Hanušová. These people, tools, and projects have helped make it possible.

## Art, music, and sound

- **Game artwork:** created with [OpenAI GPT Images](https://openai.com/). The approved application icon and its resized variants are documented in [`assets/README.md`](assets/README.md).
- **Music:** created with [Suno](https://suno.com/). The tracks used by the official game live in [`project/serakki/music/`](project/serakki/music).
- **Sound effects:** selected effects come from [Mixkit](https://mixkit.co/free-sound-effects/) and [Kenney](https://kenney.nl/assets). Their terms remain separate from Serakki's license: [Mixkit Sound Effects Free License](https://mixkit.co/license/modal/sfxFree/) and [Kenney's asset licensing information](https://kenney.nl/support). Effect files and display titles are in [`project/serakki/sfx/`](project/serakki/sfx).

## Software and development

- **A huge shoutout to [Effect](https://effect.website/).** Serakki is built on it from end to end. Its approach to effects, errors, resources, and composition is what makes a project of this size possible to build and maintain sanely.
- **[Three.js](https://threejs.org/)** (WebGPU) powers the Board's rendering and brings Serakki's world to life on screen.
- **Development assistance:** OpenAI's GPT models, including GPT-5.4, GPT-5.5, GPT-5.6, GPT-6, and Astra.
- **Other application foundations and interface tools:** [Electron](https://www.electronjs.org/), [React](https://react.dev/), [TanStack](https://tanstack.com/), and [Lucide](https://lucide.dev/), among others. [`package.json`](@game/package.json) and the lockfile record the actual dependency set and versions; each dependency keeps its own license.

Every Serakki distribution ships the same third-party notices,
[`licenses/THIRD-PARTY-NOTICES.txt`](licenses/THIRD-PARTY-NOTICES.txt): the
license files of every package locked for the Game, Studio, Web and CLI modules,
build-time packages included and platform-specific build bindings excluded, then
hand-kept notices for the native engine, runtimes, codecs and pre-bundled
libraries that no package carries. Each desktop application keeps it in the `licenses/` folder of its
installed resources, and Electron's and Chromium's license files ship with the
Electron runtime in each application. The website publishes it at
[`/licenses/THIRD-PARTY-NOTICES.txt`](https://serakki.dev/licenses/THIRD-PARTY-NOTICES.txt),
linked from its Credits page.

Credits are thanks and source references, not a transfer of rights or a
replacement for any third-party license. Serakki's own terms are in [`LICENSE`](LICENSE).
