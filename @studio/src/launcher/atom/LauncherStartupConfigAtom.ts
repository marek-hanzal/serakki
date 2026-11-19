import * as Atom from "effect/reactivity/Atom";

/** The immutable renderer startup dependencies configured before React mounts. */
export const LauncherStartupConfigAtom = Atom.make<
	| {
			readonly heroUrl: string;
	  }
	| undefined
>(undefined).pipe(Atom.keepAlive);
