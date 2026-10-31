import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { attemptTerminalItemFx } from "~/item-terminal/fx/attemptTerminalItemFx";
import { attemptQueuedLineStartFx } from "~/line-execution/fx/attemptQueuedLineStartFx";
import { selectTriggeredLineFx } from "~/line-trigger/fx/selectTriggeredLineFx";
import {
	createExpiryLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { useGameFx } from "~test/support/useGameFx";
import {
	createClockConfig,
	spawnClockItemFx,
} from "../../item-schedule/fx/clockSchedule.test/fixture";

it("keeps Lifetime and Unit lines in separate pools and carries the selected cause into the Job", () => {
	const expiry = createExpiryLine(
		createOutput([
			{
				itemUid: "expired",
			},
		]),
		"line:expiry",
	);
	const depletion = {
		...createExpiryLine(
			createOutput([
				{
					itemUid: "result",
				},
			]),
			"line:depletion",
		),
	};
	const config = createClockConfig({
		lines: [
			expiry,
			depletion,
		],
		lifetime: {
			durationMs: 100,
			lines: [
				"line:expiry",
			],
		},
		units: {
			amount: 1,
			lines: [
				"line:depletion",
			],
		},
	});
	const results = Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnClockItemFx();
			const initial = yield* readRuntimeFx();
			const runCauseFx = (cause: "expired" | "depleted") =>
				Effect.gen(function* () {
					const runtime = {
						...initial,
						items: initial.items.map((item) =>
							item.id === owner.id
								? {
										...item,
										...(cause === "expired"
											? {
													schedule: {
														...item.schedule!,
														remainingDurationMs: 0,
													},
												}
											: {
													remainingUnits: 0,
												}),
									}
								: item,
						),
					} satisfies RuntimeSchema.Type;
					const selected = yield* selectTriggeredLineFx({
						item: runtime.items[0]!,
						runtime,
						trigger: "item-termination",
						terminationCause: cause,
						randomSeed: `cause:${cause}`,
					});
					const attempted = yield* attemptTerminalItemFx({
						itemId: owner.id,
						runtime,
					});
					const request = attempted.runtime.jobQueue[0]!;
					const started = yield* attemptQueuedLineStartFx({
						requestId: request.id,
						runtime: attempted.runtime,
					});
					return {
						selected: selected?.lineUid,
						requestCause: request.terminalCause,
						jobCause:
							started.type === "started" ? started.job.terminalCause : undefined,
					};
				});
			return [
				yield* runCauseFx("expired"),
				yield* runCauseFx("depleted"),
			];
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(results).toEqual([
		{
			selected: "line:expiry",
			requestCause: "expired",
			jobCause: "expired",
		},
		{
			selected: "line:depletion",
			requestCause: "depleted",
			jobCause: "depleted",
		},
	]);
});
