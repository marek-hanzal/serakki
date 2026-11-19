import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { LauncherHeroAtom } from "~studio/launcher/atom/LauncherHeroAtom";
import { LauncherHeroAsset } from "~studio/launcher/constant/LauncherHeroAsset";
import { LauncherStartupConfigAtom } from "~studio/launcher/atom/LauncherStartupConfigAtom";

/** The last safe Hero URL, falling back while a replacement is pending. */
export const LauncherHeroUrlAtom = Atom.make((get) => {
	const config = get(LauncherStartupConfigAtom);
	const hero = get(LauncherHeroAtom);
	return AsyncResult.isSuccess(hero) && !hero.waiting
		? hero.value.url
		: (config?.heroUrl ?? LauncherHeroAsset.url);
});
