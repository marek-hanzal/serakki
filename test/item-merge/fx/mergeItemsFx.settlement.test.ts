import { constantLineConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import {
	createMergeTestConfig,
	guaranteedMergeOutput,
} from "~test/item-merge/support/createMergeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const boardFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});

describe("merge settlement", () => {
	it("rolls back terminal Job cancellation when its reservation cannot return, then retries without losing the tool", () => {
		const base = createMergeTestConfig({
			board: {
				width: 3,
				height: 1,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "use",
				effect: "remove",
			},
		});
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				target: {
					...base.items.target,
					lifetime: {
						durationMs: 100,
						enable: true,
						rules: [],
					},
					lines: [
						{
							...constantLineConditions,
							uid: "expired",
							title: "Expired",
							trigger: "item-termination",
							terminationCause: "expired",
							runtimeMs: 1000,
							input: [
								{
									type: "materials",
									mode: "reserve",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "output",
										},
									},
									quantity: {
										min: 1,
										max: 1,
									},
								},
							],
						},
					],
				},
				blocker: {
					...base.items.blocker,
					lifetime: {
						durationMs: 100,
						enable: true,
						rules: [],
					},
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "source",
					itemUid: "source",
					location: boardFn(0),
				});
				yield* spawnItemFx({
					id: "target",
					itemUid: "target",
					location: boardFn(1),
				});
				yield* spawnItemFx({
					id: "tool",
					itemUid: "output",
					location: boardFn(2),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 600,
				});
				const reserved = yield* readRuntimeFx();
				expect(reserved.items.find(({ id }) => id === "tool")?.location.scope).toBe(
					"reserved",
				);
				expect(reserved.jobs).toMatchObject([
					{
						ownerItemId: "target",
						lineUid: "expired",
					},
				]);
				yield* spawnItemFx({
					id: "blocker",
					itemUid: "blocker",
					location: boardFn(2),
				});
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				expect(
					(yield* checkRuntimeFx({
						runtime: before.runtime,
					})).issues,
				).toEqual([]);
				const source = before.runtime.items.find(({ id }) => id === "source")!;
				const target = before.runtime.items.find(({ id }) => id === "target")!;
				const attempt = yield* mergeItemsFx({
					sourceItemId: source.id,
					sourceRevision: source.revision,
					targetItemId: target.id,
					targetRevision: target.revision,
				}).pipe(Effect.result);
				expect(Result.isFailure(attempt)).toBe(true);
				if (Result.isFailure(attempt))
					expect(attempt.failure).toMatchObject({
						_tag: "PlacementUnavailableError",
						itemUid: "output",
					});
				expect(yield* transitions.read).toBe(before);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const ready = yield* readRuntimeFx();
				expect(ready.items.find(({ id }) => id === "blocker")).toBeUndefined();
				const retrySource = ready.items.find(({ id }) => id === "source")!;
				const retryTarget = ready.items.find(({ id }) => id === "target")!;
				yield* mergeItemsFx({
					sourceItemId: retrySource.id,
					sourceRevision: retrySource.revision,
					targetItemId: retryTarget.id,
					targetRevision: retryTarget.revision,
				});
				return yield* transitions.read;
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.jobs).toEqual([]);
		expect(result.runtime.items.find(({ id }) => id === "target")).toBeUndefined();
		expect(result.runtime.items.find(({ id }) => id === "tool")).toMatchObject({
			location: {
				scope: "board",
			},
		});
		expect(result.events.some((event) => event.type === "item:discarded")).toBe(false);
	});

	it("discards termination work when merge removes items for another reason", () => {
		const config = createMergeTestConfig({
			rule: {
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "consume",
				effect: "remove",
			},
			sourceTerminationOutcome: guaranteedMergeOutput(),
			targetTerminationOutcome: guaranteedMergeOutput(),
		});
		for (const item of [
			config.items.source,
			config.items.target,
		]) {
			item.terminationMode = "loose-kill";
			item.lifetime = {
				durationMs: 100,
				enable: true,
				rules: [],
			};
			item.lines = item.lines.map((line) => ({
				...line,
				terminationCause: "expired" as const,
				runtimeMs: 1000,
			}));
		}
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "source",
					itemUid: "source",
					location: boardFn(0),
				});
				yield* spawnItemFx({
					id: "target",
					itemUid: "target",
					location: boardFn(1),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 600,
				});
				const active = yield* readRuntimeFx();
				expect(active.jobs.map((job) => job.ownerItemId).sort()).toEqual([
					"source",
					"target",
				]);
				const source = active.items.find(({ id }) => id === "source")!;
				const target = active.items.find(({ id }) => id === "target")!;
				yield* mergeItemsFx({
					sourceItemId: source.id,
					sourceRevision: source.revision,
					targetItemId: target.id,
					targetRevision: target.revision,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(runtime.items).toEqual([]);
		expect(runtime.jobs).toEqual([]);
		expect(runtime.jobQueue).toEqual([]);
	});
});
