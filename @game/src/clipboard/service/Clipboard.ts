import { Context, type Effect } from "effect";

/** System clipboard writes shared by renderer surfaces. */
export interface Clipboard {
	readonly writeTextFx: (text: string) => Effect.Effect<void, unknown>;
}

export const Clipboard = Context.Service<Clipboard>("Clipboard");
