import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { LauncherLogoUrl } from "~/launcher/constant/LauncherLogoUrl";
import { preloadLauncherLogoFx } from "~/launcher/fx/preloadLauncherLogoFx";

/** Preloads and decodes the bundled launcher logo; startup and the splash wait for it. */
export const LauncherLogoAtom = RendererCommandRuntime.atom(() =>
	preloadLauncherLogoFx({
		url: LauncherLogoUrl,
	}),
).pipe(Atom.keepAlive);
