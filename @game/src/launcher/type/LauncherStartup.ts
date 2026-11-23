import type { Effect } from "effect";

export namespace LauncherStartup {
	export interface Result {
		/** Package the launcher continues; null when none is installed and always in Studio. */
		readonly defaultPackageId: string | null;
	}

	/** Each desktop application supplies its own catalog branch to the shared launcher. */
	export interface Props {
		/** Application catalog and preference hydration; decides the startup result. */
		readonly startupFx: Effect.Effect<Result, unknown, unknown>;
	}
}
