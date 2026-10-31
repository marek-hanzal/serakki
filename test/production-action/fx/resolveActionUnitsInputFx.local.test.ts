import { isMatching, P } from "ts-pattern";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { resolveActionUnitsInputFx } from "~/production-action/fx/resolveActionUnitsInputFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { UnitsSchema } from "~/production-input/schema/UnitsSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { board, unitsConfig } from "./itemUnits.test/fixture";

it("selects sorted matching targets from the pinned Runtime before charging a self payer", () => {
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "self-owner",
				itemUid: "producer:shrine",
				location: board(0),
			});
			for (const [id, x] of [
				[
					"far-first",
					3,
				],
				[
					"near-last",
					1,
				],
			] as const) {
				yield* spawnItemFx({
					id,
					itemUid: "units:tree",
					location: board(x),
				});
			}
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config: unitsConfig,
			}),
		),
	);
	const input: UnitsSchema.Type = {
		type: "units",
		query: {
			distance: "far",
			selector: {
				type: "item",
				itemUid: "units:tree",
			},
		},
		units: {
			from: "self",
			cost: 1,
		},
	};
	const read = (runtime: RuntimeSchema.Type) =>
		Effect.runSync(
			resolveActionUnitsInputFx({
				input,
				ownerItemId: "self-owner",
				reservedUnits: new Map(),
				runtime,
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.die(new Error("Read a different ambient Runtime.")),
				}),
			),
		);
	const selected = read({
		...runtime,
		items: runtime.items.map((item) =>
			item.id === "self-owner"
				? item
				: {
						...item,
						remainingUnits: 0,
					},
		),
	});
	expect(selected).toMatchObject({
		resolution: {
			type: "units",
			ready: true,
			targetItemId: "near-last",
		},
		plan: {
			type: "units",
			units: {
				itemId: "self-owner",
				cost: 1,
			},
		},
	});
	expect(
		read({
			...runtime,
			items: runtime.items.filter((item) => item.id === "self-owner"),
		}),
	).toEqual({
		resolution: {
			type: "units",
			ready: false,
		},
		plan: undefined,
	});
});

it.each([
	readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	readSpaceInstanceIdFn({
		spaceUid: "remote",
	}),
])("limits far unit payers to owner space %s regardless of the viewed space", (ownerSpace) => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "producer:double-target",

				location: {
					scope: "board",
					space: ownerSpace,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			for (const [id, space, x, y] of [
				[
					"remote-last",
					readSpaceInstanceIdFn({
						spaceUid: "room-2",
					}),
					0,
					0,
				],
				[
					"remote-next",
					readSpaceInstanceIdFn({
						spaceUid: "room-2",
					}),
					0,
					1,
				],
				[
					"remote-first",
					readSpaceInstanceIdFn({
						spaceUid: "room-2",
					}),
					3,
					0,
				],
				[
					"local",
					ownerSpace,
					3,
					1,
				],
			] as const) {
				yield* spawnItemFx({
					id,
					itemUid: "units:tree",

					location: {
						scope: "board",
						space,
						position: {
							x,
							y,
						},
					},
				});
			}
			const runtime = {
				...(yield* readRuntimeFx()),
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
			};
			const selected: string[] = [];
			const reservedUnits = new Map<string, number>();
			for (let index = 0; index < 2; index++) {
				const result = yield* resolveActionUnitsInputFx({
					ownerItemId: "owner",
					reservedUnits,
					runtime,
					input: {
						type: "units",
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: "units:tree",
							},
						},
						units: {
							from: "target",
							cost: 1,
						},
					},
				});
				if (
					!isMatching(
						{
							type: "units",
							ready: true,
							targetItemId: P.string,
						},
						result.resolution,
					)
				) {
					expect(result.plan).toBeUndefined();
					selected.push("unavailable");
					continue;
				}
				selected.push(result.resolution.targetItemId);
				reservedUnits.set(result.resolution.targetItemId, 100);
			}
			return selected;
		}).pipe(
			useGameFx({
				config: unitsConfig,
			}),
		),
	);
	expect(result).toEqual([
		"local",
		"unavailable",
	]);
});
