import { Context, type Effect } from "effect";

/** Clipboard writes used by Studio authoring surfaces. */
export interface Clipboard {
	readonly writeTextFx: (text: string) => Effect.Effect<void, unknown>;
}

export const Clipboard = Context.Service<Clipboard>("Clipboard");
