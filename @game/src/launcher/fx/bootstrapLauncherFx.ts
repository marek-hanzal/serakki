import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { LauncherHeroAsset } from "~/launcher/constant/LauncherHeroAsset";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { prepareLauncherHeroFx } from "~/launcher/fx/prepareLauncherHeroFx";
import { prepareGameLauncherStartupFx } from "~/launcher/fx/prepareGameLauncherStartupFx";

/** Publishes immutable Launcher dependencies before its root hydrator mounts. */
export const bootstrapLauncherFx = Effect.fn("bootstrapLauncherFx")(() =>
	Atom.set(LauncherStartupConfigAtom, {
		heroUrl: LauncherHeroAsset.url,
		heroFx: prepareLauncherHeroFx({
			fallbackUrl: LauncherHeroAsset.url,
		}),
		startupFx: prepareGameLauncherStartupFx(),
	}),
);
