import type { Effect } from "effect";

export namespace LauncherStartup {
	export interface Result {
		/** Package the launcher continues; null when none is installed and always in Studio. */
		readonly defaultPackageId: string | null;
	}

	export interface Hero {
		readonly url: string;
	}

	/** Each desktop application supplies its own Hero and catalog branch to the shared launcher. */
	export interface Props {
		/** Fallback Hero shown until `heroFx` succeeds. */
		readonly heroUrl: string;
		/** Resolves and preloads the Hero for one startup attempt. */
		readonly heroFx: Effect.Effect<Hero, unknown, unknown>;
		/** Application catalog and preference hydration; decides the startup result. */
		readonly startupFx: Effect.Effect<Result, unknown, unknown>;
	}
}
