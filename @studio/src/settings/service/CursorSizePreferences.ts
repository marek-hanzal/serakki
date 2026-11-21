import { Context, type Effect } from "effect";

/** The Studio host admits cursor-size changes through its shared preferences snapshot. */
export interface CursorSizePreferences {
	readonly readFx: Effect.Effect<number, unknown>;
	readonly writeFx: (size: number) => Effect.Effect<void, unknown>;
}
export const CursorSizePreferences =
	Context.Service<CursorSizePreferences>("CursorSizePreferences");
