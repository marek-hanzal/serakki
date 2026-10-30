import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createConfigFn, readCheckedFx, setupFx } from "./terminalReentry.test/fixture";

it.each([
	{
		mode: "loose-kill" as const,
		depletionLine: true,
	},
	{
		mode: "kill-switch" as const,
		depletionLine: true,
	},
])(
	"retains expiry admission when its inputs deplete the owner: $mode, alternative=$depletionLine",
	(options) => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* setupFx;
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const started = yield* readCheckedFx;
				expect(started.runtime.jobs).toHaveLength(1);
				expect(started.runtime.jobs[0]).toMatchObject({
					lineUid: "on-expired",
					terminalCause: "expired",
					remainingMs: 200,
				});
				expect(started.runtime.jobQueue).toEqual([]);
				expect(started.runtime.items.find((item) => item.id === "owner")).toMatchObject({
					remainingUnits: 0,
					location: {
						scope: "board",
					},
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readCheckedFx;
			}).pipe(
				useGameFx({
					config: createConfigFn(options),
				}),
			),
		);
		expect(result.runtime.jobs).toEqual([]);
		expect(result.runtime.jobQueue).toEqual([]);
		expect(result.runtime.items.map((item) => item.item.uid)).toEqual([
			"expiry-output",
		]);
		expect(
			result.events.filter(
				(event) => event.type === "item:expired" || event.type === "item:depleted",
			),
		).toEqual([
			expect.objectContaining({
				type: "item:expired",
				itemId: "owner",
			}),
		]);
		expect(result.events.filter((event) => event.type === "job:completed")).toHaveLength(1);
	},
);

it.each([
	"loose-kill",
	"kill-switch",
] as const)("preserves the active expiry job under external depletion (%s)", (mode) => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			const tool = yield* spawnItemFx({
				id: "tool",
				itemUid: "tool",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "initial",
					}),
					position: {
						x: 1,
						y: 0,
					},
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const before = yield* readCheckedFx;
			const owner = before.runtime.items.find((item) => item.id === "owner")!;
			yield* mergeItemsFx({
				sourceItemId: tool.id,
				sourceRevision: tool.revision,
				targetItemId: owner.id,
				targetRevision: owner.revision,
			});
			const spent = yield* readCheckedFx;
			expect(spent.runtime.jobs).toEqual(before.runtime.jobs);
			expect(spent.runtime.jobQueue).toEqual([]);
			expect(spent.runtime.items.find((item) => item.id === "owner")).toMatchObject({
				remainingUnits: 0,
				location: {
					scope: "board",
				},
			});
			expect(
				spent.events.some(
					(event) =>
						event.type === "job:aborted" ||
						event.type === "item:expired" ||
						event.type === "item:depleted",
				),
			).toBe(false);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return yield* readCheckedFx;
		}).pipe(
			useGameFx({
				config: createConfigFn({
					mode,
					selfSpend: false,
					depletionLine: true,
				}),
			}),
		),
	);
	expect(result.runtime.items.map((item) => item.item.uid).sort()).toEqual([
		"expiry-output",
		"tool",
	]);
	expect(
		result.events.filter(
			(event) => event.type === "item:expired" || event.type === "item:depleted",
		),
	).toEqual([
		expect.objectContaining({
			type: "item:expired",
		}),
	]);
});

it("keeps the queued expiry identity and older ordinary work when another action depletes the owner", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			const tool = yield* spawnItemFx({
				id: "tool",
				itemUid: "tool",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "initial",
					}),
					position: {
						x: 1,
						y: 0,
					},
				},
			});
			yield* enqueueLineFx({
				ownerItemId: "owner",
				lineUid: "old-work",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const before = yield* readCheckedFx;
			expect(before.runtime.jobQueue).toHaveLength(1);
			expect(before.runtime.jobQueue[0]).toMatchObject({
				lineUid: "on-expired",
				terminalCause: "expired",
			});
			const owner = before.runtime.items.find((item) => item.id === "owner")!;
			yield* mergeItemsFx({
				sourceItemId: tool.id,
				sourceRevision: tool.revision,
				targetItemId: owner.id,
				targetRevision: owner.revision,
			});
			const spent = yield* readCheckedFx;
			expect(spent.runtime.jobs).toEqual(before.runtime.jobs);
			expect(spent.runtime.jobQueue).toEqual(before.runtime.jobQueue);
			expect(spent.runtime.items.find((item) => item.id === "owner")?.location.scope).toBe(
				"board",
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1000,
			});
			return yield* readCheckedFx;
		}).pipe(
			useGameFx({
				config: createConfigFn({
					selfSpend: false,
					depletionLine: true,
				}),
			}),
		),
	);
	expect(result.runtime.items.map((item) => item.item.uid).sort()).toEqual([
		"expiry-output",
		"tool",
		"work-output",
	]);
	expect(result.runtime.jobs).toEqual([]);
	expect(result.runtime.jobQueue).toEqual([]);
});

it.each([
	0,
	200,
])(
	"preserves the expiry cause across grouped and split elapsed time (duration %i)",
	(durationMs) => {
		for (const chunks of [
			[
				100,
				200,
			],
			[
				300,
			],
		]) {
			const events = Effect.runSync(
				Effect.gen(function* () {
					yield* setupFx;
					const causes: string[] = [];
					for (const elapsedMs of chunks) {
						yield* advanceRuntimeElapsedFx({
							elapsedMs,
						});
						const transition = yield* readCheckedFx;
						causes.push(
							...transition.events
								.filter(
									(event) =>
										event.type === "item:expired" ||
										event.type === "item:depleted",
								)
								.map((event) => event.type),
						);
					}
					return causes;
				}).pipe(
					useGameFx({
						config: createConfigFn({
							durationMs,
						}),
					}),
				),
			);
			expect(events).toEqual([
				"item:expired",
			]);
		}
	},
);

it("keeps a hydrated live session running when an accepted expiry line self-depletes", async () => {
	const config = createConfigFn();
	const state = Effect.runSync(
		setupFx.pipe(
			Effect.map((transition) =>
				fromRuntimeFn({
					runtime: transition.runtime,
				}),
			),
			useGameFx({
				config,
			}),
		),
	);
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		state,
		tickIntervalMs: 5,
	});
	try {
		await expect
			.poll(
				() =>
					session.getFatalErrorFn() !== null ||
					session.getSnapshotFn().items.some((item) => item.item.uid === "expiry-output"),
			)
			.toBe(true);
		expect(session.getFatalErrorFn()).toBeNull();
		expect(session.getSnapshotFn().items.map((item) => item.item.uid)).toEqual([
			"expiry-output",
		]);
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
