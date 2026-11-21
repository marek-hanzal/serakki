import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { CursorSizeAtom } from "~/application-settings/atom/CursorSizeAtom";
import { CursorSizeSchema } from "~/application-settings/schema/CursorSizeSchema";
import { CursorSizePreferences } from "~studio/application-settings/service/CursorSizePreferences";

/** Accepted slider changes settle with their projection even after the control retires. */
export const setCursorSizeAtom = RendererCommandRuntime.fn(
	(size: number) =>
		Effect.gen(function* () {
			const selected = CursorSizeSchema.parse(size);
			yield* (yield* CursorSizePreferences).writeFx(selected);
			yield* Atom.set(CursorSizeAtom, selected);
		}).pipe(Effect.uninterruptible),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));
