import { discardChangedMoveSelectionFx } from "~/item-move/fx/discardChangedMoveSelectionFx";
import { Effect } from "effect";
import { assertOwnerIdleFx } from "~/production-job/fx/assertOwnerIdleFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { selectImmediateLineFx } from "~/production-line/fx/selectImmediateLineFx";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { applyImmediateLineInputsFx } from "~/production-input/fx/applyImmediateLineInputsFx";
import { withOutcomeCascadeFx } from "~/outcome/fx/withOutcomeCascadeFx";
import { InteractionUnavailableError } from "~/item-apply-receive/error/InteractionUnavailableError";

interface PreparedBranch {
	readonly branch: "dragged" | "target";
	readonly subject: BoardRuntimeItemSchema.Type;
	readonly executionUid: string;
	readonly input: readonly InputRun.Plan[];
	readonly outcome?: resolveOutcomeTableFx.Result;
}

/** Both branches observe one pre-Apply/Receive world. Ordered claims deliberately do no backtracking. */
export const applyInteractionRuntimeFx = Effect.fn("applyInteractionRuntimeFx")(function* ({
	rule,
	runtime,
	source,
	target,
	visitedInteractions,
}: {
	readonly rule: InteractionSchema.Type;
	readonly ruleIndex: number;
	readonly runtime: RuntimeSchema.Type;
	readonly source: BoardRuntimeItemSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
	readonly visitedInteractions?: ReadonlySet<string>;
}) {
	if (rule.on === "apply")
		yield* assertOwnerIdleFx({
			ownerItemId: source.id,
			runtime,
		});
	const owner = rule.on === "receive" ? target : source;
	const conditionRuntime = yield* readRuntimeFx();
	const prepared: PreparedBranch[] = [];
	const order =
		rule.first === "dragged"
			? ([
					"dragged",
					"target",
				] as const)
			: ([
					"target",
					"dragged",
				] as const);
	for (const branch of order) {
		const references = branch === "dragged" ? rule.dragged : rule.receiver;
		if (references === undefined) continue;
		const subject = branch === "dragged" ? source : target;
		const candidates: selectImmediateLineFx.Candidate[] = [];
		for (const { lineUid, weight } of references) {
			const line = owner.item.lines.find(({ uid }) => uid === lineUid);
			if (line === undefined)
				return yield* new LineNotFoundError({
					itemId: owner.id,
					lineUid,
				});
			candidates.push({
				line,
				weight,
				executionUid: readItemLineUseUidFn({
					type: "interaction",
					uid: rule.uid,
					branch,
					lineUid,
				}),
			});
		}
		const selected = yield* selectImmediateLineFx({
			definitions: owner.item,
			subjectItemId: subject.id,
			candidates,
			origin: subject.location,
			runtime,
			conditionRuntime,
			conditionSubject: subject,
			priorInput: prepared.flatMap(({ input }) => input),
		});
		if (selected === undefined)
			return yield* new InteractionUnavailableError({
				interactionUid: rule.uid,
				branch,
				reason: "no-ready-line",
			});
		prepared.push({
			branch,
			subject,
			executionUid: selected.executionUid,
			input: selected.input,
			outcome:
				selected.line.outcome === undefined
					? undefined
					: yield* resolveOutcomeTableFx({
							definitions: owner.item,
							ownerItemId: subject.id,
							origin: subject.location,
							placementOrigin: target.location,
							contextRuntime: runtime,
							subject,
							interactionTargetItemId: target.id,
							outcome: selected.line.outcome,
						}),
		});
	}
	// All Counter payments precede all destructive input cleanup, across both branches.
	const paid = yield* applyImmediateLineInputsFx({
		lines: prepared.map(({ subject, executionUid, input }) => ({
			ownerItemId: subject.id,
			executionUid,
			input,
		})),
		runtime,
	});
	let draft = paid.runtime;
	const moveSelectionChanges: string[] = [];
	const facts: EngineFact[] = [
		...paid.facts,
	];
	// Advance before nested interactions; rejection discards this cursor along with the complete draft.
	draft = {
		...draft,
		items: yield* Effect.forEach(draft.items, (item) =>
			item.id === owner.id
				? reviseRuntimeItemFx({
						item: {
							...item,
							interactionSequence: (item.interactionSequence ?? 0) + 1,
						},
					})
				: Effect.succeed(item),
		),
	};
	for (const { branch, subject, outcome } of prepared) {
		const live = draft.items.find(({ id }) => id === subject.id);
		if (live?.location.scope !== "board" || live.item.uid !== subject.item.uid)
			return yield* new InteractionUnavailableError({
				interactionUid: rule.uid,
				branch,
				reason: "subject-changed",
			});
		if (outcome === undefined) continue;
		const applied = yield* applyOutcomeTableFx({
			ownershipRuntime: runtime,
			outcome,
			runtime: draft,
			visitedInteractions,
		});
		if (applied.type === "block")
			return yield* Effect.fail(
				yield* discardChangedMoveSelectionFx(applied.error, moveSelectionChanges),
			);
		moveSelectionChanges.push(...(applied.moveSelectionChanges ?? []));
		draft = applied.runtime;
		if (applied.effects.length > 0)
			facts.push({
				type: "outcome:applied",
				originItemId: subject.id,
				effects: applied.effects,
			});
	}
	return {
		moveSelectionChanges,
		runtime: draft,
		facts,
	};
}, withOutcomeCascadeFx);
