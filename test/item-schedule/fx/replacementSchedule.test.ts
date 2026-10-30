import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { useGameFx } from "~test/support/useGameFx";
import { createConfigFn, readCheckedFx, setupFx } from "./replacementSchedule.test/fixture";

it("does not age a fresh disabled Lifetime using the replaced definition's enable state", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			yield* enqueueLineFx({
				ownerItemId: "mover",
				lineUid: "move",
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
						enable: false,
						rules: [],
					},
				}),
			}),
		),
	);
	for (const transition of result) {
		expect(transition.runtime.items).toHaveLength(1);
		expect(transition.runtime.items[0]).toMatchObject({
			id: "target",
			item: {
				uid: "new",
			},
			schedule: {
				remainingDurationMs: 100,
			},
		});
		expect(transition.events.some((event) => event.type === "item:expired")).toBe(false);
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
				yield* enqueueLineFx({
					ownerItemId: "mover",
					lineUid: "move",
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const first = yield* readCheckedFx;
				expect(first.runtime.items).toHaveLength(1);
				const target = first.runtime.items[0]!;
				expect(target.id).toBe("target");
				expect(target.schedule?.remainingDurationMs).toBe(100);
				expect(target.schedule).not.toBe(
					before.runtime.items.find((item) => item.id === "target")?.schedule,
				);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const second = yield* readCheckedFx;
				expect(second.runtime.items).toEqual([]);
				expect(second.events.filter((event) => event.type === "item:expired")).toHaveLength(
					1,
				);
			}).pipe(
				useGameFx({
					config: createConfigFn(
						{
							lifetime: {
								durationMs: 100,
								enable: true,
								rules: [],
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
			yield* enqueueLineFx({
				ownerItemId: "mover",
				lineUid: "move",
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
			expect(second.runtime.jobs).toHaveLength(1);
			expect(second.runtime.jobs[0]).toMatchObject({
				ownerItemId: "target",
				lineUid: "pulse",
				remainingMs: 1000,
			});
		}).pipe(
			useGameFx({
				config: createConfigFn({
					interval: {
						intervalMs: 100,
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
			yield* mergeItemsFx({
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
			expect(after.events.filter((event) => event.type === "item:expired")).toHaveLength(1);
		}).pipe(
			useGameFx({
				config: createConfigFn({
					lifetime: {
						durationMs: 100,
						enable: true,
						rules: [],
					},
				}),
			}),
		),
	);
});

it("transport still ages the preserved schedule using its step-start physical rule context", () => {
	const config = createConfigFn({});
	delete config.items.mover!.merge;
	config.items.mover!.lifetime = {
		durationMs: 500,
		enable: false,
		rules: [
			{
				type: "enable",
				when: [
					{
						type: "exists",
						query: {
							distance: "close",
							selector: {
								type: "item",
								itemUid: "old",
							},
						},
					},
				],
			},
		],
	};
	config.items.mover!.interval = {
		intervalMs: 200,
	};
	config.items.old!.merge = [
		{
			action: "space",
			space: {
				type: "space",
				spaceUid: "room-7",
			},
			effect: "keep",
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* setupFx;
			yield* enqueueLineFx({
				ownerItemId: "mover",
				lineUid: "move",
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
				elapsedMs: 100,
			});
			const second = yield* readCheckedFx;
			expect(
				second.runtime.items.find((item) => item.id === "mover")?.schedule,
			).toMatchObject({
				remainingDurationMs: 400,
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
