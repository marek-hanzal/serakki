import { Context, type Effect } from "effect";

/** Desktop host actions over local diagnostics, separate from HTTP log writes. */
export interface DiagnosticsFiles {
	readonly openDirectoryFx: Effect.Effect<void, unknown>;
	readonly exportFx: Effect.Effect<boolean, unknown>;
}
export const DiagnosticsFiles = Context.Service<DiagnosticsFiles>("DiagnosticsFiles");
