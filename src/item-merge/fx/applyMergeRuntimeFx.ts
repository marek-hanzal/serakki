import { Effect } from "effect";
import { assertOwnerIdleFx } from "~/production-job/fx/assertOwnerIdleFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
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
import { MergeUnavailableError } from "~/item-merge/error/MergeUnavailableError";

interface PreparedBranch {
	readonly branch: "dragged" | "target";
	readonly subject: BoardRuntimeItemSchema.Type;
	readonly executionUid: string;
	readonly input: readonly InputRun.Plan[];
	readonly outcome?: resolveOutcomeTableFx.Result;
}

/** Both branches observe one pre-Merge world. Ordered claims deliberately do no backtracking. */
export const applyMergeRuntimeFx = Effect.fn("applyMergeRuntimeFx")(function* ({
	rule,
	runtime,
	source,
	target,
	visitedMerges,
}: {
	readonly rule: MergeSchema.Type;
	readonly ruleIndex: number;
	readonly runtime: RuntimeSchema.Type;
	readonly source: BoardRuntimeItemSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
	readonly visitedMerges?: ReadonlySet<string>;
}) {
	if (rule.on === "dragged")
		yield* assertOwnerIdleFx({
			ownerItemId: source.id,
			runtime,
		});
	const owner = rule.on === "received" ? target : source;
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
					type: "merge",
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
			return yield* new MergeUnavailableError({
				mergeUid: rule.uid,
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
							lineUid: selected.line.uid,
							mergeActionId: `merge:${rule.uid}:${branch}:${owner.mergeSequence ?? 0}`,
							origin: subject.location,
							placementOrigin: target.location,
							contextRuntime: runtime,
							subject,
							mergeTargetItemId: target.id,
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
	const facts: EngineFact[] = [
		...paid.facts,
	];
	// Advance before nested merges; rejection discards this cursor along with the complete draft.
	draft = {
		...draft,
		items: yield* Effect.forEach(draft.items, (item) =>
			item.id === owner.id
				? reviseRuntimeItemFx({
						item: {
							...item,
							mergeSequence: (item.mergeSequence ?? 0) + 1,
						},
					})
				: Effect.succeed(item),
		),
	};
	for (const { branch, subject, outcome } of prepared) {
		const live = draft.items.find(({ id }) => id === subject.id);
		if (live?.location.scope !== "board" || live.item.uid !== subject.item.uid)
			return yield* new MergeUnavailableError({
				mergeUid: rule.uid,
				branch,
				reason: "subject-changed",
			});
		if (outcome === undefined) continue;
		const applied = yield* applyOutcomeTableFx({
			ownershipRuntime: runtime,
			outcome,
			runtime: draft,
			visitedMerges,
		});
		if (applied.type === "block") return yield* applied.error;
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
}, withOutcomeCascadeFx);
