import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { LauncherLogoAtom } from "~/launcher/atom/LauncherLogoAtom";

/** True only after the bundled logo has completed its preload/decode contract. */
export const LauncherLogoReadyAtom = Atom.make((get) => {
	const logo = get(LauncherLogoAtom);
	return AsyncResult.isSuccess(logo) && !logo.waiting;
});
