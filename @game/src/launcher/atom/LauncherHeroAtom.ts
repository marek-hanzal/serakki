import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";

/** Resolves and preloads the application's Hero for one attempt. */
export const LauncherHeroAtom = RendererCommandRuntime.atom((get) => {
	const config = get(LauncherStartupConfigAtom);
	if (config === undefined) {
		return Effect.fail(new Error("Launcher startup is not configured."));
	}
	return config.heroFx;
}).pipe(Atom.keepAlive);
