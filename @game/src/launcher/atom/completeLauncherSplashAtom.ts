import * as Atom from "effect/reactivity/Atom";
import { RendererAtomRuntime } from "~/application-runtime/atom/RendererAtomRuntime";
import { LauncherSplashCompletedAtom } from "~/launcher/atom/LauncherSplashCompletedAtom";

/** Marks the startup splash complete idempotently through the shared registry. */
export const completeLauncherSplashAtom = RendererAtomRuntime.fn((_input: void) =>
	Atom.set(LauncherSplashCompletedAtom, true),
);
