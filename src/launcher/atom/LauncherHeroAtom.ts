import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { prepareLauncherHeroFx } from "~/launcher/fx/prepareLauncherHeroFx";

/** Resolves and preloads the selected installed Hero URL for one attempt. */
export const LauncherHeroAtom = RendererCommandRuntime.atom((get) => {
	const config = get(LauncherStartupConfigAtom);
	if (config === undefined) {
		return Effect.fail(new Error("Launcher startup is not configured."));
	}
	if (config.bootstrapFx !== undefined) {
		return Effect.succeed({
			url: config.heroUrl,
		});
	}
	return prepareLauncherHeroFx({
		fallbackUrl: config.heroUrl,
	});
}).pipe(Atom.keepAlive);
