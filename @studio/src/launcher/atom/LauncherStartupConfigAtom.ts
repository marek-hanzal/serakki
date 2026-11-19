import * as Atom from "effect/reactivity/Atom";
import type { LauncherStartup } from "~studio/launcher/type/LauncherStartup";

/** The immutable renderer startup dependencies configured before React mounts. */
export const LauncherStartupConfigAtom = Atom.make<LauncherStartup.Props | undefined>(
	undefined,
).pipe(Atom.keepAlive);
