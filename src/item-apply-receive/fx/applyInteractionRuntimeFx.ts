import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { Effect, Option } from "effect";
import { match } from "ts-pattern";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

interface PreparedBranch {
	readonly subject: RuntimeItemSchema.Type;
	readonly branch: InteractionUnavailableError.Branch;
	readonly outcome: resolveOutcomeTableFx.Result;
}

const assertInteractionAvailabilityFx = Effect.fnUntraced(function* ({
	conditionUid,
	interactionUid,
	branch,
	owner,
	subject,
	conditionRuntime,
	contextRuntime,
}: {
	readonly conditionUid: string;
	readonly interactionUid: string;
	readonly branch: InteractionUnavailableError.Branch;
	readonly owner: RuntimeItemSchema.Type;
	readonly subject: RuntimeItemSchema.Type;
	readonly conditionRuntime: RuntimeSchema.Type;
	readonly contextRuntime: RuntimeSchema.Type;
}) {
	const availability = yield* evaluateConditionGateFx({
		definitions: owner.item,
		conditionUid,
		runtime: conditionRuntime,
		contextRuntime,
		origin: subject.location,
		subjectItemId: subject.id,
		subject,
	});
	if (!availability.active)
		return yield* new InteractionUnavailableError({
			interactionUid,
			branch,
			detail: {
				reason: "availability-unmet",
				condition: availability,
			},
		});
});

/** Both branches resolve against one pre-interaction world and settle in owner-first order. */
export const applyInteractionRuntimeFx = Effect.fnUntraced(function* ({
	rule,
	runtime,
	source,
	target,
}: {
	readonly rule: InteractionSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly source: RuntimeItemSchema.Type;
	readonly target: RuntimeItemSchema.Type;
}) {
	yield* assertItemAvailableFx(runtime.items.find(({ id }) => id === source.id) ?? source);
	yield* assertItemAvailableFx(runtime.items.find(({ id }) => id === target.id) ?? target);
	const { owner, order } = match(rule.on)
		.with("apply", () => ({
			owner: source,
			order: [
				"dragged",
				"target",
			] as const,
		}))
		.with("receive", () => ({
			owner: target,
			order: [
				"target",
				"dragged",
			] as const,
		}))
		.exhaustive();
	const conditionRuntime = yield* readRuntimeFx();
	const prepared: PreparedBranch[] = [];
	for (const branch of order) {
		const { action, subject } = match(branch)
			.with("dragged", () => ({
				action: rule.dragged,
				subject: source,
			}))
			.with("target", () => ({
				action: rule.receiver,
				subject: target,
			}))
			.exhaustive();
		if (action === undefined) continue;
		const { available, ...outcome } = action;
		if (available !== undefined)
			yield* assertInteractionAvailabilityFx({
				conditionUid: available,
				interactionUid: rule.uid,
				branch,
				owner,
				subject,
				conditionRuntime,
				contextRuntime: runtime,
			});
		prepared.push({
			subject,
			branch,
			outcome: yield* resolveOutcomeTableFx({
				definitions: owner.item,
				ownerItemId: subject.id,
				origin: subject.location,
				placementOrigin: target.location,
				contextRuntime: runtime,
				subject,
				interactionTargetItemId: target.id,
				outcome,
			}),
		});
	}
	let draft = runtime;
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));

	const facts: EngineFact[] = [];
	// Rejection discards this cursor along with the complete draft.
	// A profiled contact updates one cursor without allocating an Effect for every untouched Item.
	const interactionItems = draft.items.slice();
	const interactionIndex =
		runtimeItemIndex?.findSlotFn(draft.items, owner.id) ??
		draft.items.findIndex((item) => item.id === owner.id);
	if (interactionIndex !== -1) {
		const item = interactionItems[interactionIndex];
		interactionItems[interactionIndex] = yield* reviseRuntimeItemFx({
			item: {
				...item,
				interactionSequence: (item.interactionSequence ?? 0) + 1,
			},
		});
	}
	runtimeItemIndex?.shareTopologyFn(draft.items, interactionItems);
	draft = {
		...draft,
		items: interactionItems,
	};
	for (const { subject, outcome, branch } of prepared) {
		const liveIndex =
			runtimeItemIndex?.findSlotFn(draft.items, subject.id) ??
			draft.items.findIndex(({ id }) => id === subject.id);
		const live = draft.items[liveIndex];
		if (live === undefined || live.item.uid !== subject.item.uid)
			return yield* new InteractionUnavailableError({
				interactionUid: rule.uid,
				branch,
				detail: {
					reason: "subject-changed",
					itemId: subject.id,
				},
			});
		const applied = yield* applyOutcomeTableFx({
			outcome,
			runtime: draft,
		});
		if (applied.type === "block") return yield* Effect.fail(applied.error);

		draft = applied.runtime;
		if (applied.effects.length > 0)
			facts.push({
				type: "outcome:applied",
				originItemId: subject.id,
				effects: applied.effects,
			});
	}
	return {
		runtime: draft,
		facts,
	};
});
