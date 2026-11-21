import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { CursorSizeAtom } from "~/settings/atom/CursorSizeAtom";
import { CursorSizePreferences } from "~studio/settings/service/CursorSizePreferences";

/** Restores the accepted choice before Studio Board presentation mounts. */
export const bootstrapCursorSizeFx = Effect.fn("bootstrapCursorSizeFx")(function* () {
	const size = yield* (yield* CursorSizePreferences).readFx;
	yield* Atom.set(CursorSizeAtom, size);
});
