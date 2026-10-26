import { Context, type Effect } from "effect";
import type { CursorSizeSchema } from "~/application-settings/schema/CursorSizeSchema";

/** The selected host admits cursor-size changes through its shared preferences snapshot. */
export interface CursorSizePreferences {
	readonly readFx: Effect.Effect<CursorSizeSchema.Type, unknown>;
	readonly writeFx: (size: CursorSizeSchema.Type) => Effect.Effect<void, unknown>;
}
export const CursorSizePreferences =
	Context.Service<CursorSizePreferences>("CursorSizePreferences");
