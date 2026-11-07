import { Effect } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";

export namespace resolveCounterSelfFx {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
		readonly subjectItemId?: string;
	}
}

/** A supplied interaction participant may be newborn or absent from the pinned world. */
export const resolveCounterSelfFx = Effect.fnUntraced(function* ({
	runtime,
	contextRuntime,
	subject: suppliedSubject,
	subjectItemId,
}: resolveCounterSelfFx.Props) {
	if (suppliedSubject !== undefined && suppliedSubject.id !== subjectItemId)
		return yield* new CounterEvaluationError({
			itemId: subjectItemId,
			reason: "invalid-subject",
		});
	const subject =
		suppliedSubject ??
		runtime.items.find((item) => item.id === subjectItemId) ??
		contextRuntime?.items.find((item) => item.id === subjectItemId);
	if (subject === undefined)
		return yield* new CounterEvaluationError({
			itemId: subjectItemId,
			reason: "missing-subject",
		});
	return subject;
});
