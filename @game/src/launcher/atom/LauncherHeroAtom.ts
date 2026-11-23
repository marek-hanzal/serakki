import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { LauncherHeroAsset } from "~/launcher/constant/LauncherHeroAsset";
import { preloadLauncherHeroFx } from "~/launcher/fx/preloadLauncherHeroFx";

/** Preloads and decodes the bundled launcher Hero; startup and the splash wait for it. */
export const LauncherHeroAtom = RendererCommandRuntime.atom(() =>
	preloadLauncherHeroFx({
		url: LauncherHeroAsset.url,
	}),
).pipe(Atom.keepAlive);
