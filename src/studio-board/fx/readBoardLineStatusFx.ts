import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import type { LineRunUnavailableError } from "~/production-line/error/LineRunUnavailableError";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLineStatusSchema } from "~/studio-board/schema/BoardLineStatusSchema";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { readLineRuleBlockersFn } from "~/production-line/fn/readLineRuleBlockersFn";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { resolveJobQueueFx } from "~/production-job/fx/resolveJobQueueFx";
import { readEffectiveLineFn } from "~/production-line/fn/readEffectiveLineFn";
import { isLineAdmissionOpenFn } from "~/production-line/fn/isLineAdmissionOpenFn";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { assertLineEnqueueConditionsFx } from "~/production-job/fx/assertLineEnqueueConditionsFx";
import { resolveActiveJobStatusFx } from "~/production-job/fx/resolveActiveJobStatusFx";
import { readJobRunBlockersFx } from "~/production-job/fx/readJobRunBlockersFx";

/** Expected admission failures carry engine-owned reason/index; presentation never rechecks Units. */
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
				reason: P.union("input-unavailable", "units-unavailable"),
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
export const readBoardLineStatusFx = Effect.fn("readBoardLineStatusFx")(function* ({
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
	const selected = readEffectiveLineFn({
		ownerItemId,
		ownerItem: owner.item,
		runtime,
	});
	const queue =
		owner.item.lines.length === 0
			? undefined
			: yield* resolveJobQueueFx({
					owner,
					runtime,
				});
	const jobs = yield* Effect.forEach(queue?.jobs ?? [], (job) =>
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
				lineUid: job.lineUid,
				lineTitle: owner.item.lines.find((line) => line.uid === job.lineUid)?.title ?? null,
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
	const lines = yield* Effect.forEach(
		owner.item.lines.filter((line) => line.trigger === "manual"),
		(line) =>
			Effect.gen(function* () {
				const start = yield* resolveLineStartFx({
					ownerItemId,
					lineUid: line.uid,
					runtime,
				});
				const coverage = yield* readLineInputAutofillCoverageFx({
					ownerItemId,
					lineUid: line.uid,
					runtime,
				});
				const ruleBlockers = readLineRuleBlockersFn({
					line,
					gate: start.run.availability,
				});
				const open = isLineAdmissionOpenFn({
					owner,
					lineUid: line.uid,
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
				const rejection = yield* assertLineEnqueueConditionsFx({
					resolution: start,
					runtime,
				}).pipe(
					Effect.as(undefined),
					Effect.catchTag("LineRunUnavailableError", (error) => Effect.succeed(error)),
				);
				enqueueBlockers.push(...readEnqueueRejectionBlockersFn(rejection));
				const startBlockers: BoardLineStatusSchema.Type["lines"][number]["start"]["blockers"] =
					[
						...enqueueBlockers,
					];
				const inputs = start.run.input.map(({ resolution }, inputIndex) => ({
					inputIndex,
					type: resolution.type,
					ready: resolution.ready,
					...match(resolution)
						.with(
							{
								type: "materials",
							},
							({ missingQuantity }) => ({
								missingQuantity,
							}),
						)
						.otherwise(() => ({})),
				}));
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
				if (start.hasExpiredInput)
					startBlockers.push({
						type: "expired-input",
					});
				return {
					lineUid: line.uid,
					title: line.title,
					shown: start.run.show,
					enabled: start.run.enable,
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
		defaultLineUid: selected?.uid ?? null,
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
			lineUid: request.lineUid,
			lineTitle: owner.item.lines.find((line) => line.uid === request.lineUid)?.title ?? null,
		})),
		lines,
	} satisfies BoardLineStatusSchema.Type;
});
