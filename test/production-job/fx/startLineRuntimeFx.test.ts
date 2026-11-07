import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { useGameFx } from "~test/support/useGameFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { completeJobTransitionFx } from "~/production-job/fx/completeJobTransitionFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";

describe("startLineRuntimeFx", () => {
	it("keeps two owned Production recipes isolated through start, delivery and completion", () => {
		const base = createJobTestConfig(4);
		const production = base.items.forge.production;
		const first = production?.lines[0];
		if (production === undefined || first === undefined)
			throw new Error("Expected Production fixture.");
		const slow = {
			...first,
			...first,
			uid: "production:slow",
			runtimeMs: {
				base: 3000,
			},
		};
		const slowExecutionUid = readItemLineUseUidFn({
			type: "production",
			uid: slow.uid,
		});
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				forge: {
					...timeConditions,
					...base.items.forge,
					production: {
						...production,
						lines: [
							first,
							slow,
						],
					},
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const prepared = yield* readRuntimeFx();
				const secondTool = prepared.items.find(
					(item) => item.item.uid === "tool" && item.location.scope === "board",
				);
				if (secondTool === undefined)
					return yield* Effect.die(new Error("Expected second tool."));
				yield* bufferInputMaterialForTestFx({
					ownerItemId: "runtime:forge",
					executionUid: slowExecutionUid,
					inputIndex: 1,
					sourceItemId: secondTool.id,
					sourceItemRevision: secondTool.revision,
				});
				yield* autofillLineInputFx({
					ownerItemId: "runtime:forge",
					executionUid: slowExecutionUid,
					inputIndex: 0,
				});
				const pending = yield* enqueueLineFx({
					ownerItemId: "runtime:forge",
					executionUid: slowExecutionUid,
				});
				yield* setLineSelectionFx({
					ownerItemId: "runtime:forge",
					selection: "default",
					productionUid: slow.uid,
				});
				const before = yield* readRuntimeFx();
				const consumedSource = before.items.find(
					(item) => item.item.uid === "water" && item.location.scope === "input",
				);
				if (consumedSource === undefined) {
					return yield* Effect.die(new Error("Expected stored water input."));
				}
				const reservedSource = before.items.find(
					(item) =>
						item.item.uid === "tool" &&
						item.location.scope === "input" &&
						item.id !== secondTool.id,
				);
				if (reservedSource === undefined)
					return yield* Effect.die(new Error("Expected stored tool input."));

				const [job, runtime, facts] = yield* startLineRuntimeFx({
					ownerItemId: "runtime:forge",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:forge:run",
					}),
					runtime: before,
				});
				const readyRuntime = {
					...runtime,
					jobs: runtime.jobs.map((candidate) =>
						candidate.id === job.id
							? {
									...candidate,
									remainingMs: 0,
								}
							: candidate,
					),
				};
				const itemIndex = yield* createRuntimeItemIndexFx();
				itemIndex.readPopulationFn(readyRuntime.items);
				const completed = yield* completeJobTransitionFx({
					jobId: job.id,
					runtime: readyRuntime,
				}).pipe(Effect.provideService(RuntimeItemIndexFx, itemIndex));
				let delivered = completed.runtime;
				for (let step = 0; step < 10 && delivered.jobs.length === 0; step++)
					delivered = (yield* advanceRuntimeStepFx(delivered)).runtime;

				return {
					consumedSource,
					reservedSource,
					facts,
					job,
					runtime,
					pending,
					secondTool,
					completed,
					delivered,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.runtime.jobs).toEqual([
			result.job,
		]);
		expect(result.job).toMatchObject({
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: first.uid,
			}),
			durationMs: 1000,
		});
		expect(result.runtime.defaultProductionByOwnerItemId["runtime:forge"]).toBe(slow.uid);
		expect(result.runtime.jobQueue).toEqual([
			result.pending,
		]);
		expect(
			result.runtime.items.find((item) => item.id === result.secondTool.id)?.location,
		).toMatchObject({
			scope: "input",
			executionUid: slowExecutionUid,
			inputIndex: 1,
		});
		expect(
			result.runtime.items.filter(
				(item) =>
					item.location.scope === "delivery" &&
					item.location.phase === "outbound" &&
					item.location.target.executionUid === slowExecutionUid,
			),
		).toHaveLength(3);
		expect(result.completed.runtime.jobs).toEqual([]);
		expect(
			result.completed.runtime.items.some((item) => item.id === result.consumedSource.id),
		).toBe(false);
		expect(result.completed.runtime.jobQueue).toEqual([
			result.pending,
		]);
		expect(result.delivered.jobs).toHaveLength(1);
		expect(result.delivered.jobs[0]).toMatchObject({
			executionUid: slowExecutionUid,
			durationMs: 3000,
		});
		expect(
			result.runtime.items.find((item) => item.id === result.consumedSource.id),
		).toBeUndefined();
		expect(
			result.runtime.items.find((item) => item.id === result.reservedSource.id),
		).toMatchObject({
			location: {
				jobId: result.job.id,
				scope: "reserved",
			},
		});
		expect(
			result.completed.runtime.items.find((item) => item.id === result.reservedSource.id),
		).toMatchObject({
			item: result.reservedSource.item,
			location: {
				scope: "board",
			},
		});
		expect(result.facts).toContainEqual({
			type: GameEventEnumSchema.enum.ItemConsumed,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			sourceItemId: result.consumedSource.id,
			itemUid: "water",
			sourceLocation: result.consumedSource.location,
		});
		expect(result.facts).toContainEqual(
			expect.objectContaining({
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: result.consumedSource,
			}),
		);
		expect(
			result.completed.facts.some(
				(event) =>
					event.type === GameEventEnumSchema.enum.ItemConsumed ||
					event.type === GameEventEnumSchema.enum.ItemRemoved,
			),
		).toBe(false);
	});
});
