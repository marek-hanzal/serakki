import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { expect, it } from "vitest";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { autofillLineInputsFx } from "~test/support/autofillLineInputsFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	inputRuntimeTestConfig,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";

const target = {
	ownerItemId: "runtime:workshop",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:workshop:build",
	}),
	inputIndex: 1,
};
const workshop = inputRuntimeTestConfig.items.workshop;
// Two compatible slots expose accidental allocation to a sibling before filtering the plan.
const config = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
	items: {
		...inputRuntimeTestConfig.items,
		workshop: {
			...timeConditions,
			...workshop,
			production: {
				...workshop.production!,
				lines: workshop.production!.lines.map((production) => ({
					...production,
					line: {
						...production.line,
						input: [
							production.line.input[0],
							{
								...production.line.input[0],
								mode: "reserve",
							},
							...production.line.input.slice(1),
						],
					},
				})),
			},
		},
	},
});
const spawnOwnerFx = () =>
	spawnItemFx({
		id: target.ownerItemId,
		itemUid: "workshop",
		location: workshopLocation,
	});
const spawnWaterFx = (count: number) =>
	Effect.forEach(
		Array.from(
			{
				length: count,
			},
			(_, index) => index,
		),
		(index) =>
			spawnItemFx({
				id: index === 0 ? "runtime:water" : `runtime:water:${index}`,
				itemUid: "water",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: (index + 1) % 5,
						y: Math.floor((index + 1) / 5),
					},
				},
			}),
	);

it("targets only the clicked reserve slot, accounts for incoming stock and settles via ordinary delivery without starting work", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			const transitions = yield* CommittedTransitionsFx;
			const beforeEmpty = yield* transitions.read;
			expect(yield* autofillLineInputFx(target)).toBe(0);
			expect((yield* transitions.read).sequence).toBe(beforeEmpty.sequence);
			yield* spawnWaterFx(7);
			expect(yield* autofillLineInputFx(target)).toBe(3);
			const delivering = yield* readRuntimeFx();
			expect(delivering.items.find((item) => item.id === "runtime:water")).toMatchObject({
				location: {
					scope: "delivery",
					target: {
						kind: "line-input",
						ownerItemId: target.ownerItemId,
						executionUid: target.executionUid,
						inputIndex: 1,
					},
				},
			});
			expect(delivering.items.some((item) => item.location.scope === "input")).toBe(false);
			yield* spawnItemFx({
				id: "runtime:extra",
				itemUid: "water",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 4,
						y: 1,
					},
				},
			});
			const beforeRetry = yield* readRuntimeFx();
			expect(yield* autofillLineInputFx(target)).toBe(0);
			expect(yield* readRuntimeFx()).toEqual(beforeRetry);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 2000,
			});
			const settled = yield* readRuntimeFx();
			const buffered = settled.items.filter((item) => item.location.scope === "input");
			expect(buffered).toHaveLength(3);
			for (const item of buffered)
				expect(item.location).toMatchObject({
					ownerItemId: target.ownerItemId,
					executionUid: target.executionUid,
					inputIndex: 1,
				});
			expect(settled.jobs).toEqual([]);
			expect(settled.jobQueue).toEqual([]);
			expect(settled.items.filter((item) => item.item.uid === "water")).toHaveLength(8);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("tops up a partly buffered slot without overfilling or claiming its sibling", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx(1);
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 2000,
			});
			for (const x of [
				2,
				3,
				4,
			])
				yield* spawnItemFx({
					id: `runtime:extra:${x}`,
					itemUid: "water",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x,
							y: 1,
						},
					},
				});
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(2);
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(0);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 2000,
			});
			const settled = yield* readRuntimeFx();
			expect(
				settled.items.filter(
					(item) => item.location.scope === "input" && item.location.inputIndex === 0,
				),
			).toHaveLength(3);
			expect(
				settled.items.filter(
					(item) => item.location.scope === "input" && item.location.inputIndex === 1,
				),
			).toHaveLength(0);
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(0);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("rejects a fill click once its line has started, preserving committed material", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx(7);
			yield* autofillLineInputsFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 2000,
			});
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const before = yield* readRuntimeFx();
			expect(before.jobs).toHaveLength(1);
			expect(yield* Effect.flip(autofillLineInputFx(target))).toMatchObject({
				_tag: "LineInputClosedError",
			});
			expect(yield* readRuntimeFx()).toEqual(before);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("rejects an Autofill click targeting a non-material slot", () => {
	const counterConfig = GameConfigSchema.parse({
		...config,
		items: {
			...config.items,
			workshop: {
				...config.items.workshop,
				counters: [
					{
						uid: "energy",
						title: "Energy",
						initial: 1,
						min: 0,
					},
				],
				production: {
					...config.items.workshop.production!,
					lines: config.items.workshop.production!.lines.map((production) => ({
						...production,
						line: {
							...production.line,
							input: [
								...production.line.input,
								{
									type: "counter",
									target: {
										type: "self",
									},
									counterUid: "energy",
									cost: 1,
								},
							],
						},
					})),
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx(7);
			const before = yield* readRuntimeFx();
			expect(
				yield* Effect.flip(
					autofillLineInputFx({
						...target,
						inputIndex: 2,
					}),
				),
			).toMatchObject({
				_tag: "InputMaterialNotFoundError",
			});
			expect(yield* readRuntimeFx()).toEqual(before);
		}).pipe(
			useGameFx({
				config: counterConfig,
			}),
		),
	);
});
