import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { exactDropCommandFn } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	ReplacementTestUids as U,
	createConfigFn,
	pulseLine,
	readCheckedFx,
	removeLine,
	setupFx,
} from "./replacementSchedule.test/fixture";

it("does not retroactively age a fresh Lifetime or implicitly remove its surviving owner", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* setupFx;
			const owner = before.runtime.items.find((item) => item.item.uid === U.mover)!;
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.move,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const first = yield* readCheckedFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 300,
			});
			return [
				{
					before,
					transition: first,
				},
				{
					before,
					transition: yield* readCheckedFx,
				},
			];
		}).pipe(
			useGameFx({
				config: createConfigFn({
					interval: [
						{
							uid: U.phase,
							intervalMs: 100,
							...pulseLine.outcome,
						},
					],
				}),
			}),
		),
	);
	for (const [index, { before, transition }] of result.entries()) {
		expect(transition.runtime.items).toHaveLength(1);
		expect(transition.runtime.items[0]?.id).not.toBe(
			before.runtime.items.find((item) => item.item.uid === U.old)?.id,
		);
		expect(transition.runtime.items[0]).toMatchObject({
			item: {
				uid: U.new,
			},
			schedule: {
				[U.phase]: {
					remainingMs: 100,
				},
			},
		});
		expect(transition.runtime.items[0]?.counters?.[U.pulses]?.value).toBe(index === 0 ? 0 : 3);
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
				const owner = before.runtime.items.find((item) => item.item.uid === U.mover)!;
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.move,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const first = yield* readCheckedFx;
				expect(first.runtime.items).toHaveLength(1);
				const target = first.runtime.items[0]!;
				expect(target.id).not.toBe(
					before.runtime.items.find((item) => item.item.uid === U.old)?.id,
				);
				expect(target.schedule?.[U.phase].remainingMs).toBe(100);
				expect(target.schedule).not.toBe(
					before.runtime.items.find((item) => item.item.uid === U.old)?.schedule,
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
							interval: [
								{
									uid: U.phase,
									intervalMs: 100,
									...(removeLine.outcome ?? {
										type: "sequence",
										outcome: [],
									}),
								},
							],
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
			const before = yield* setupFx;
			const owner = before.runtime.items.find((item) => item.item.uid === U.mover)!;
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.move,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const first = yield* readCheckedFx;
			expect(first.runtime.items[0]?.schedule).toMatchObject({
				[U.interval]: {
					remainingMs: 100,
				},
			});
			expect(first.runtime.items[0]?.counters?.[U.pulses]?.value).toBe(0);
			expect(first.runtime.jobs).toEqual([]);

			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const second = yield* readCheckedFx;
			expect(second.runtime.items[0]?.counters?.[U.pulses]?.value).toBe(1);
			expect(second.runtime.jobs).toEqual([]);
		}).pipe(
			useGameFx({
				config: createConfigFn({
					interval: [
						{
							uid: U.interval,
							intervalMs: 100,
							...(pulseLine.outcome ?? {
								type: "sequence",
								outcome: [],
							}),
						},
					],
				}),
			}),
		),
	);
});

it("ages a replacement normally when it already existed before the step", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* setupFx;
			const source = before.runtime.items.find((item) => item.item.uid === U.mover)!;
			const target = before.runtime.items.find((item) => item.item.uid === U.old)!;
			const drop = yield* dropItemFx(exactDropCommandFn(source, target));
			expect(drop.kind).toBe("interaction");
			expect((yield* readCheckedFx).runtime.items[0]?.schedule?.[U.phase].remainingMs).toBe(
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
					interval: [
						{
							uid: U.phase,
							intervalMs: 100,
							...(removeLine.outcome ?? {
								type: "sequence",
								outcome: [],
							}),
						},
					],
				}),
			}),
		),
	);
});

it("transport still ages the preserved schedule using its step-start physical rule context", () => {
	const config = createConfigFn({});
	delete config.items[U.mover]!.interactions;
	config.items[U.mover]!.interval = [
		...(config.items[U.mover]!.interval ?? []).filter((timer) => timer.uid !== U.moverPhase),
		{
			uid: U.moverPhase,
			intervalMs: 500,
			type: "sequence",
			outcome: [],
		},
	];
	config.items[U.mover]!.interval = [
		{
			uid: U.moverInterval,
			intervalMs: 200,
			...pulseLine.outcome,
		},
		...config.items[U.mover]!.interval!,
	];
	config.items[U.old]!.interactions = [
		{
			uid: U.receive,
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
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
											spaceUid: U.room7,
										},
									},
								],
							},
						],
					},
				],
			},
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* setupFx;
			const owner = before.runtime.items.find((item) => item.item.uid === U.mover)!;
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.move,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const first = yield* readCheckedFx;
			const mover = first.runtime.items.find((item) => item.item.uid === U.mover)!;
			expect(mover.location).toMatchObject({
				space: readSpaceInstanceIdFn({
					spaces: first.runtime.spaces,
					spaceUid: U.room7,
				}),
			});
			expect(mover.revision).not.toBe(
				before.runtime.items.find((item) => item.item.uid === U.mover)?.revision,
			);
			expect(mover.schedule).toMatchObject({
				[U.moverPhase]: {
					remainingMs: 400,
				},
				[U.moverInterval]: {
					remainingMs: 100,
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: SimulationStepMs,
			});
			const second = yield* readCheckedFx;
			expect(
				second.runtime.items.find((item) => item.item.uid === U.mover)?.schedule,
			).toMatchObject({
				[U.moverPhase]: {
					remainingMs: 300,
				},
				[U.moverInterval]: {
					remainingMs: 200,
				},
			});
			expect(
				second.runtime.items.find((item) => item.id === mover.id)?.counters?.[U.pulses]
					?.value,
			).toBe(1);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
