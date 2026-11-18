import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { CursorSizeAtom } from "~/application-settings/atom/CursorSizeAtom";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";

/** Restores the accepted player choice before Game or Studio Board presentation mounts. */
export const bootstrapCursorSizeFx = Effect.fn("bootstrapCursorSizeFx")(function* () {
	const size = yield* (yield* CursorSizePreferences).readFx;
	yield* Atom.set(CursorSizeAtom, size);
});
