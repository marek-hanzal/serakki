import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { LauncherHeroAtom } from "~studio/launcher/atom/LauncherHeroAtom";

/** True only after the selected Hero has completed its preload/decode contract. */
export const LauncherHeroReadyAtom = Atom.make((get) => {
	const hero = get(LauncherHeroAtom);
	return AsyncResult.isSuccess(hero) && !hero.waiting;
});
