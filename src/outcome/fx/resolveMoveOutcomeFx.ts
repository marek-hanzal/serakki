import { Effect } from "effect";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { OutcomeContextError } from "~/outcome/error/OutcomeContextError";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Capture exact Self and the authored selector; routing waits for ordered application. */
export const resolveMoveOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	subjectItemId,
	subject,
	contextRuntime,
}: {
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "move";
		}
	>;
	readonly subjectItemId?: string;
	readonly subject?: RuntimeItemSchema.Type;
	readonly contextRuntime?: RuntimeSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();

	const self =
		subject ??
		runtime.items.find(({ id }) => id === subjectItemId) ??
		contextRuntime?.items.find(({ id }) => id === subjectItemId);
	if (self === undefined || self.id !== subjectItemId)
		return yield* new OutcomeContextError({
			reason: "missing-self",
		});
	return {
		type: "move",
		ownerItemId: self.id,
		ownerItemUid: self.item.uid,
		target: outcome.target,
	} satisfies ResolvedOutcome.Move;
});
