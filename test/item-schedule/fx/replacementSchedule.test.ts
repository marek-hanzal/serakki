import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { useGameFx } from "~test/support/useGameFx";
import { createConfigFn, readCheckedFx, setupFx } from "./replacementSchedule.test/fixture";

it("does not retroactively age a fresh Lifetime or implicitly remove its surviving owner", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			yield* startLineFx({
				ownerItemId: "mover",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "move",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const first = yield* readCheckedFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 300,
			});
			return [
				first,
				yield* readCheckedFx,
			];
		}).pipe(
			useGameFx({
				config: createConfigFn({
					lifetime: {
						durationMs: 100,
						lines: [],
					},
				}),
			}),
		),
	);
	for (const [index, transition] of result.entries()) {
		expect(transition.runtime.items).toHaveLength(1);
		expect(transition.runtime.items[0]?.id).not.toBe("target");
		expect(transition.runtime.items[0]).toMatchObject({
			item: {
				uid: "new",
			},
			schedule: {
				remainingDurationMs: index === 0 ? 100 : 0,
			},
		});
		expect(transition.events.filter((event) => event.type === "item:expired")).toHaveLength(
			index === 0 ? 0 : 1,
		);
	}
});

it.each([
	false,
	true,
])(
	"a new Lifetime starts earning time at the next boundary, including same-definition replacement (%s)",
	(sameDefinition) => {
		Effect.runSync(
			Effect.gen(function* () {
				const before = yield* setupFx;
				yield* startLineFx({
					ownerItemId: "mover",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "move",
					}),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const first = yield* readCheckedFx;
				expect(first.runtime.items).toHaveLength(1);
				const target = first.runtime.items[0]!;
				expect(target.id).not.toBe("target");
				expect(target.schedule?.remainingDurationMs).toBe(100);
				expect(target.schedule).not.toBe(
					before.runtime.items.find((item) => item.id === "target")?.schedule,
				);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const second = yield* readCheckedFx;
				expect(second.runtime.items).toEqual([]);
				expect(
					second.events.filter((event) => event.type === "item:disappeared"),
				).toHaveLength(1);
			}).pipe(
				useGameFx({
					config: createConfigFn(
						{
							lifetime: {
								durationMs: 100,
								lines: [
									{
										lineUid: "remove",
										weight: 1,
									},
								],
							},
						},
						sameDefinition,
					),
				}),
			),
		);
	},
);

it("does not admit an Interval pulse retroactively in its replacement step", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			yield* startLineFx({
				ownerItemId: "mover",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "move",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const first = yield* readCheckedFx;
			expect(first.runtime.items[0]?.schedule).toMatchObject({
				remainingIntervalMs: 100,
			});
			expect(first.runtime.items[0]?.schedule?.pulseSequence ?? 0).toBe(0);
			expect(first.runtime.jobs).toEqual([]);
			expect(first.runtime.jobQueue).toEqual([]);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const second = yield* readCheckedFx;
			expect(second.runtime.items[0]?.schedule?.pulseSequence).toBe(1);
			expect(second.runtime.jobs).toEqual([]);
			expect(second.runtime.jobQueue).toEqual([]);
		}).pipe(
			useGameFx({
				config: createConfigFn({
					interval: {
						intervalMs: 100,
						lines: [
							{
								lineUid: "pulse",
								weight: 1,
							},
						],
					},
				}),
			}),
		),
	);
});

it("ages a replacement normally when it already existed before the step", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* setupFx;
			const source = before.runtime.items.find((item) => item.id === "mover")!;
			const target = before.runtime.items.find((item) => item.id === "target")!;
			yield* applyReceiveItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			});
			expect((yield* readCheckedFx).runtime.items[0]?.schedule?.remainingDurationMs).toBe(
				100,
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const after = yield* readCheckedFx;
			expect(after.runtime.items).toEqual([]);
			expect(after.events.filter((event) => event.type === "item:disappeared")).toHaveLength(
				1,
			);
		}).pipe(
			useGameFx({
				config: createConfigFn({
					lifetime: {
						durationMs: 100,
						lines: [
							{
								lineUid: "remove",
								weight: 1,
							},
						],
					},
				}),
			}),
		),
	);
});

it("transport still ages the preserved schedule using its step-start physical rule context", () => {
	const config = createConfigFn({});
	delete config.items.mover!.interactions;
	config.items.mover!.lifetime = {
		durationMs: 500,
		lines: [],
	};
	config.items.mover!.interval = {
		intervalMs: 200,
		lines: [],
	};
	config.items.old!.interactions = [
		{
			uid: "interaction:179e7a6c0425e27175ab3ee7",
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: [
				{
					lineUid: "interaction-line:179e7a6c0425e27175ab3ee7:dragged",
					weight: 1,
				},
			],
		},
	];
	config.items.old!.lines.push({
		uid: "interaction-line:179e7a6c0425e27175ab3ee7:dragged",
		title: "dragged Apply/Receive",
		enable: "condition:always",
		disable: "condition:never",
		input: [],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
									destination: {
										type: "space",
										spaceUid: "room-7",
									},
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* setupFx;
			yield* startLineFx({
				ownerItemId: "mover",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "move",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const first = yield* readCheckedFx;
			const mover = first.runtime.items.find((item) => item.id === "mover")!;
			expect(mover.location).toMatchObject({
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
			});
			expect(mover.revision).not.toBe(
				before.runtime.items.find((item) => item.id === "mover")?.revision,
			);
			expect(mover.schedule).toMatchObject({
				remainingDurationMs: 400,
				remainingIntervalMs: 100,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const second = yield* readCheckedFx;
			expect(
				second.runtime.items.find((item) => item.id === "mover")?.schedule,
			).toMatchObject({
				remainingDurationMs: 300,
				remainingIntervalMs: 200,
				pulseSequence: 1,
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
