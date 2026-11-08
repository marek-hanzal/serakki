import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLineStatusSchema } from "~/studio-board/schema/BoardLineStatusSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { readProductionLineRuleBlockersFn } from "~/production/fn/readProductionLineRuleBlockersFn";
import { isLineAdmissionOpenFn } from "~/production-job/fn/isLineAdmissionOpenFn";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import { readJobRunBlockersFx } from "~/production-job/fx/readJobRunBlockersFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

/** Projects admission and committed work from one immutable read, never by probing a mutation. */
export const readBoardLineStatusFx = Effect.fnUntraced(function* ({
	ownerItemId,
	runtime,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const owner = yield* readRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	const productionLines = owner.item.production?.lines ?? [];
	const jobs = yield* Effect.forEach(
		runtime.jobs.filter((job) => job.ownerItemId === owner.id),
		(job) =>
			Effect.gen(function* () {
				const line = readProductionLineFn({
					item: owner.item,
					productionUid: job.productionUid,
				});
				const blockers = yield* readJobRunBlockersFx({
					job,
					runtime,
				});
				return {
					jobId: job.id,
					productionUid: job.productionUid,
					lineTitle: line?.title ?? null,
					durationMs: job.durationMs,
					remainingMs: job.remainingMs,
					status: yield* resolveActiveJobStatusFx({
						job,
						runtime,
					}),
					canContinue: blockers.length === 0,
					blockers,
				};
			}),
	);
	const lines = yield* Effect.forEach(productionLines, (line) =>
		Effect.gen(function* () {
			const start = yield* resolveLineStartFx({
				ownerItemId,
				productionUid: line.uid,
				runtime,
				explain: true,
			});
			const visibility = yield* evaluateConditionGateFx({
				definitions: owner.item,
				conditionUid: line.visible,
				explain: false,
				origin: owner.location,
				subject: owner,
				subjectItemId: owner.id,
				runtime,
			});
			const ruleBlockers = [
				...readProductionLineRuleBlockersFn({
					conditionUid: line.available,
					gate: start.run.availability,
				}),
				...readProductionLineRuleBlockersFn({
					conditionUid: line.runWhile,
					gate: start.run.runWhile,
				}),
			];
			const open = isLineAdmissionOpenFn({
				owner,
				productionUid: line.uid,
			});
			const startBlockers: BoardLineStatusSchema.Type["lines"][number]["start"]["blockers"] =
				[
					...ruleBlockers,
				];
			if (!open)
				startBlockers.push({
					type: "owner-unavailable",
				});
			const inputs = start.run.input.map(({ resolution }, inputIndex) => ({
				inputIndex,
				ready: resolution.ready,
				missingQuantity: resolution.missingQuantity,
				availableQuantity: resolution.availableQuantity,
			}));
			for (const input of inputs) {
				if (input.ready) continue;
				startBlockers.push({
					type: "missing-material",
					inputIndex: input.inputIndex,
					missingQuantity: input.missingQuantity,
				});
			}
			if (jobs.length > 0)
				startBlockers.push({
					type: "owner-busy",
				});
			return {
				productionUid: line.uid,
				title: line.title,
				shown: visibility.active,
				enabled: start.run.available,
				runtimeMs: start.run.runtimeMs,
				inputsReady: inputs.every((input) => input.ready),
				inputs,
				ruleBlockers,
				start: {
					allowed: start.ready && startBlockers.length === 0,
					blockers: startBlockers,
				},
			};
		}),
	);
	return {
		ownerItemId,
		itemUid: owner.item.uid,
		title: owner.item.title,
		location: owner.location,
		jobs,
		lines,
	} satisfies BoardLineStatusSchema.Type;
});
