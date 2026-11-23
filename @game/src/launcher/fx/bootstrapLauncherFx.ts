import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { prepareGameLauncherStartupFx } from "~/launcher/fx/prepareGameLauncherStartupFx";

/** Publishes immutable Launcher dependencies before its root hydrator mounts. */
export const bootstrapLauncherFx = Effect.fn("bootstrapLauncherFx")(() =>
	Atom.set(LauncherStartupConfigAtom, {
		startupFx: prepareGameLauncherStartupFx(),
	}),
);
