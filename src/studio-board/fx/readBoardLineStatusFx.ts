import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import type { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLineStatusSchema } from "~/studio-board/schema/BoardLineStatusSchema";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { readLineRuleBlockersFn } from "~/production-line/fn/readLineRuleBlockersFn";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { resolveJobQueueFx } from "~/production-job/fx/resolveJobQueueFx";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { isLineAdmissionOpenFn } from "~/production-job/fn/isLineAdmissionOpenFn";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import { readJobRunBlockersFx } from "~/production-job/fx/readJobRunBlockersFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

/** Expected admission failures carry engine-owned reason/index; presentation never repeats admission. */
const readEnqueueRejectionBlockersFn = (
	rejection: LineRunUnavailableError | undefined,
): BoardLineStatusSchema.Type["lines"][number]["enqueue"]["blockers"] =>
	match(rejection)
		.returnType<BoardLineStatusSchema.Type["lines"][number]["enqueue"]["blockers"]>()
		.with(
			undefined,
			{
				reason: "disabled",
			},
			() => [],
		)
		.with(
			{
				reason: "invalid-runtime",
			},
			() => [
				{
					type: "invalid-runtime",
				},
			],
		)
		.with(
			{
				reason: "input-unavailable",
				inputIndex: P.number,
			},
			({ reason, inputIndex }) => [
				{
					type: reason,
					inputIndex,
				},
			],
		)
		.otherwise(() => [
			{
				type: "enqueue-conditions",
			},
		]);

/** Projects admission and committed work from one immutable read, never by probing a mutation. */
export const readBoardLineStatusFx = Effect.fnUntraced(function* ({
	ownerItemId,
	runtime,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const owner = yield* readBoardRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	const productionLines = readItemLineUsesFn({
		item: owner.item,
	}).filter((line) => line.type === "production");
	const selected = readEffectiveLineFn({
		ownerItemId,
		ownerItem: owner.item,
		runtime,
	});
	const queue =
		productionLines.length === 0
			? undefined
			: yield* resolveJobQueueFx({
					owner,
					runtime,
				});
	const jobs = yield* Effect.forEach(
		runtime.jobs.filter((job) => job.ownerItemId === owner.id),
		(job) =>
			Effect.gen(function* () {
				const materials = runtime.items.filter(
					isMatching({
						location: {
							scope: P.union("job", "reserved"),
							jobId: job.id,
						},
					}),
				);
				const consumed = materials.filter((item) => item.location.scope === "job").length;
				const blockers = yield* readJobRunBlockersFx({
					job,
					runtime,
				});
				return {
					jobId: job.id,
					executionUid: job.executionUid,
					lineTitle:
						readItemLineUseFn({
							item: owner.item,
							executionUid: job.executionUid,
						})?.title ?? null,
					durationMs: job.durationMs,
					remainingMs: job.remainingMs,
					status: yield* resolveActiveJobStatusFx({
						job,
						runtime,
					}),
					canContinue: blockers.length === 0,
					blockers,
					materials: {
						consumed,
						reserved: materials.length - consumed,
					},
				};
			}),
	);
	const lines = yield* Effect.forEach(productionLines, (line) =>
		Effect.gen(function* () {
			const start = yield* resolveLineStartFx({
				ownerItemId,
				executionUid: line.uid,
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
			const coverage = yield* readLineInputAutofillCoverageFx({
				ownerItemId,
				executionUid: line.uid,
				runtime,
			});
			const ruleBlockers = readLineRuleBlockersFn({
				conditionUid: line.available,
				gate: start.run.availability,
			});
			const open = isLineAdmissionOpenFn({
				owner,
				executionUid: line.uid,
			});
			const enqueueBlockers: BoardLineStatusSchema.Type["lines"][number]["enqueue"]["blockers"] =
				[
					...ruleBlockers,
				];
			if (!open)
				enqueueBlockers.push({
					type: "owner-unavailable",
				});
			if (!start.queue.available)
				enqueueBlockers.push({
					type: "queue-full",
				});
			const rejection = yield* assertLineEnqueueConditionsFx(start.run).pipe(
				Effect.as(undefined),
				Effect.catchTag("LineRunUnavailableError", (error) => Effect.succeed(error)),
			);
			enqueueBlockers.push(...readEnqueueRejectionBlockersFn(rejection));
			const startBlockers: BoardLineStatusSchema.Type["lines"][number]["start"]["blockers"] =
				[
					...enqueueBlockers,
				];
			const inputs = start.run.input.map(({ resolution }, inputIndex) =>
				match(resolution)
					.returnType<BoardLineStatusSchema.Type["lines"][number]["inputs"][number]>()
					.with(
						{
							type: "materials",
						},
						({ missingQuantity, ready }) => ({
							inputIndex,
							type: "materials",
							ready,
							missingQuantity,
						}),
					)
					.with(
						{
							type: "counter",
						},
						({ ready, counterUid, cost, available, payer }) => ({
							inputIndex,
							type: "counter",
							ready,
							counterUid,
							cost,
							available,
							payerItemId: payer?.itemId,
							payerItemUid: payer?.itemUid,
						}),
					)
					.exhaustive(),
			);
			for (const input of inputs) {
				if (input.ready) continue;
				startBlockers.push(
					match(input)
						.returnType<(typeof startBlockers)[number]>()
						.with(
							{
								type: "materials",
								missingQuantity: P.number.gt(0),
							},
							({ inputIndex, missingQuantity }) => ({
								type: "missing-material",
								inputIndex,
								missingQuantity,
							}),
						)
						.otherwise(({ inputIndex }) => ({
							type: "input-unavailable",
							inputIndex,
						})),
				);
			}
			if (jobs.length > 0)
				startBlockers.push({
					type: "owner-busy",
				});
			if (start.hasPendingDeliveries)
				startBlockers.push({
					type: "pending-delivery",
				});
			return {
				executionUid: line.uid,
				title: line.title,
				shown: visibility.active,
				enabled: start.run.available,
				runtimeMs: start.run.runtimeMs ?? null,
				inputsReady: inputs.every((input) => input.ready),
				inputs,
				ruleBlockers,
				enqueue: {
					allowed: enqueueBlockers.length === 0,
					blockers: enqueueBlockers,
				},
				start: {
					allowed: start.ready && startBlockers.length === 0,
					blockers: startBlockers,
				},
				autofill: {
					complete: coverage.type === "complete",
					selectedItemCount: coverage.plan.entry.length,
					missingQuantity: coverage.plan.remainingMissingQuantity,
				},
			};
		}),
	);
	return {
		ownerItemId,
		itemUid: owner.item.uid,
		title: owner.item.title,
		location: owner.location,
		defaultProductionUid: selected?.sourceUid ?? null,
		queue:
			queue === undefined
				? null
				: {
						used: queue.used,
						capacity: queue.capacity,
						available: queue.available,
					},
		jobs,
		requests: (queue?.requests ?? []).map((request) => ({
			requestId: request.id,
			executionUid: request.executionUid,
			lineTitle:
				productionLines.find((line) => line.uid === request.executionUid)?.title ?? null,
		})),
		lines,
	} satisfies BoardLineStatusSchema.Type;
});
