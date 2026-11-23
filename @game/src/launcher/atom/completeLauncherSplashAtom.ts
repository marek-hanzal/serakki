import * as Atom from "effect/reactivity/Atom";
import { LauncherSplashCompletedAtom } from "~/launcher/atom/LauncherSplashCompletedAtom";

/** Marks the startup splash complete idempotently through the shared registry. */
export const completeLauncherSplashAtom = Atom.fn((_input: void) =>
	Atom.set(LauncherSplashCompletedAtom, true),
);
