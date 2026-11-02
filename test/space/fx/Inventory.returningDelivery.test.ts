import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { it as effectIt } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect, it } from "vitest";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { removeInventoryItemFx } from "~test/space/support/inventoryTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import {
	prepareReturningInventoryMaterialFx,
	returningInventoryConfigFn,
	returningInventoryStateFn,
} from "./Inventory.returningDelivery.test/fixture";

describe("Inventory destruction during material return", () => {
	it.each([
		"remove",
		"expire",
	] as const)(
		"settles a remote identity at its leased home when its return room is destroyed by %s",
		(mode) => {
			const state = returningInventoryStateFn();
			if (mode === "expire")
				state.items[0]!.schedule = {
					remainingDurationMs: 100,
				};
			const result = Effect.runSync(
				Effect.gen(function* () {
					const before = yield* prepareReturningInventoryMaterialFx;
					if (mode === "expire")
						yield* advanceRuntimeElapsedFx({
							elapsedMs: 100,
						});
					else yield* removeInventoryItemFx("first");
					const after = yield* readRuntimeFx();
					const hydrated = yield* fromStateFx({
						state: fromRuntimeFn({
							runtime: after,
						}),
					});
					return {
						before,
						after,
						hydrated,
					};
				}).pipe(
					useGameFx({
						config: returningInventoryConfigFn(mode === "expire"),
						state,
					}),
				),
			);
			const material = result.before.items.find(({ id }) => id === "material")!;
			expect(material.location).toMatchObject({
				scope: "delivery",
				phase: "returning",
				origin: {
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 2,
						y: 0,
					},
				},
				returnFrom: {
					space: readSpaceInstanceIdFn({
						spaceUid: "room",
						ownerItemId: "first",
					}),
				},
			});
			expect(result.after.items.find(({ id }) => id === "material")).toEqual({
				...material,
				revision: expect.any(String),
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 2,
						y: 0,
					},
				},
			});
			for (const id of [
				"buffered-child",
				"room-content",
				"nested-content",
			])
				expect(result.after.items.find((item) => item.id === id)).toBe(
					result.before.items.find((item) => item.id === id),
				);
			expect(result.after.defaultProductionByOwnerItemId).toEqual({
				material: "hold",
			});
			expect(result.after.spaceUidByInstance).toEqual({
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
				[readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "material",
				})]: "room",
				[readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "buffered-child",
				})]: "room",
			});
			expect(result.after.items.some(({ id }) => id === "first" || id === "producer")).toBe(
				false,
			);
			expect(
				fromRuntimeFn({
					runtime: result.hydrated,
				}),
			).toEqual(
				fromRuntimeFn({
					runtime: result.after,
				}),
			);
		},
	);

	it("discards a returning home inside a nested room before attempting settlement", () => {
		const state = returningInventoryStateFn();
		state.items[0]!.inventories = {
			room: readSpaceInstanceIdFn({
				spaceUid: "room",
				ownerItemId: "first",
			}),
		};
		state.spaceUidByInstance[
			readSpaceInstanceIdFn({
				spaceUid: "room",
				ownerItemId: "first",
			})
		] = "room";
		state.spaceUidByInstance[
			readSpaceInstanceIdFn({
				spaceUid: "room",
				ownerItemId: "room-owner",
			})
		] = "room";
		state.items.push({
			id: "room-owner",
			itemUid: "token",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "first",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
			inventories: {
				room: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "room-owner",
				}),
			},
		});
		state.items.find(({ id }) => id === "material")!.location = {
			scope: "delivery",
			phase: "returning",
			generation: 1,
			origin: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "room-owner",
				}),
				position: {
					x: 1,
					y: 0,
				},
			},
			returnFrom: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "first",
				}),
				position: {
					x: 1,
					y: 0,
				},
			},
			remainingDurationMs: 300,
		};
		const result = Effect.runSync(
			Effect.gen(function* () {
				const before = yield* readRuntimeFx();
				const after = yield* removeInventoryItemFx("first");
				const transition = yield* (yield* CommittedTransitionsFx).read;
				return {
					before,
					after,
					transition,
				};
			}).pipe(
				useGameFx({
					config: returningInventoryConfigFn(),
					state,
				}),
			),
		);
		expect(result.after.items.map(({ id }) => id)).toEqual([
			"producer",
		]);
		expect(result.after.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		});
		expect(result.after.defaultProductionByOwnerItemId).toEqual({});
		expect(result.after.jobs).toEqual([]);
		expect(result.after.jobQueue).toEqual([]);
		expect(result.transition.events).toContainEqual({
			type: "item:removed",
			snapshot: result.before.items.find(({ id }) => id === "material"),
		});
	});

	effectIt.effect("keeps a real session running when Tick expires a remote return room", () =>
		Effect.gen(function* () {
			const state = returningInventoryStateFn();
			state.items[0]!.schedule = {
				remainingDurationMs: 100,
			};
			const session = yield* createGameSessionFx({
				config: prepareGameConfigFn(returningInventoryConfigFn(true)),
				state,
				tickIntervalMs: 100,
			});
			try {
				yield* session.runFx(prepareReturningInventoryMaterialFx);
				yield* TestClock.adjust(100);
				expect(session.getFatalErrorFn()).toBeNull();
				expect(
					session.getSnapshotFn().items.find(({ id }) => id === "material")?.location,
				).toEqual({
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 2,
						y: 0,
					},
				});
				expect(session.getSnapshotFn().items.some(({ id }) => id === "first")).toBe(false);
			} finally {
				yield* session.disposeWithoutSaveFx;
			}
		}),
	);
});
