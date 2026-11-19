import * as Atom from "effect/reactivity/Atom";
import { LauncherAccentReadyAtom } from "~studio/launcher/atom/LauncherAccentReadyAtom";
import { LauncherHeroReadyAtom } from "~studio/launcher/atom/LauncherHeroReadyAtom";

/** True once both accent and Hero resource are ready to render. */
export const LauncherVisualReadyAtom = Atom.make(
	(get) => get(LauncherAccentReadyAtom) && get(LauncherHeroReadyAtom),
);
