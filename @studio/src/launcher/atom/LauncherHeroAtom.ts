import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { LauncherStartupConfigAtom } from "~studio/launcher/atom/LauncherStartupConfigAtom";
import { preloadLauncherHeroFx } from "~studio/launcher/fx/preloadLauncherHeroFx";

export const LauncherHeroAtom = RendererCommandRuntime.atom((get) => {
	const config = get(LauncherStartupConfigAtom);
	return config === undefined
		? Effect.fail(new Error("Launcher startup is not configured."))
		: preloadLauncherHeroFx({
				url: config.heroUrl,
			}).pipe(
				Effect.as({
					url: config.heroUrl,
				}),
			);
}).pipe(Atom.keepAlive);
