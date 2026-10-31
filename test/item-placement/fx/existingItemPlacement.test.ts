import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { placeRuntimeItemFx } from "~/item-placement/fx/placeRuntimeItemFx";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { placementTestConfig } from "~test/item-placement/support/placementTestConfig";

const boardFn = (
	x: number,
	y: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
) => ({
	scope: "board" as const,
	space,
	position: {
		x,
		y,
	},
});
const materialLineFn = (uid: string, itemUid: string, max: number) => ({
	...constantLineConditions,
	uid,
	title: uid,
	input: [
		{
			type: "materials",
			mode: "reserve",
			query: {
				distance: "far",
				selector: {
					type: "item",
					itemUid,
				},
			},
			quantity: {
				min: 1,
				max,
			},
		},
	],
});
const config = prepareGameConfigFn(
	GameConfigSchema.parse({
		...placementTestConfig,
		meta: {
			...placementTestConfig.meta,
			board: {
				width: 3,
				height: 3,
			},
		},
		items: {
			...placementTestConfig.items,
			origin: {
				...constantConditions,
				...placementTestConfig.items.origin,
				lines: [
					materialLineFn("line:owner", "log", 2),
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:owner",
							lineUid: "line:owner",
							runtimeMs: 1000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			log: {
				...constantConditions,
				...placementTestConfig.items.log,
				lines: [
					materialLineFn("line:passive", "permit", 1),
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:passive",
							lineUid: "line:passive",
							runtimeMs: 1000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
		spaces: placementTestConfig.spaces.map((space) => ({
			...space,
			width: 3,
			height: 3,
		})),
	}),
);

const fixtureFn = (scope: "input" | "board") => {
	const itemFn = (id: string, uid: string, location: RuntimeItemSchema.Type["location"]) => ({
		id,
		item: config.itemById.get(uid)!,
		revision: `revision:${id}`,
		location,
	});
	return RuntimeSchema.parse({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "room-7",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
			[readSpaceInstanceIdFn({
				spaceUid: "room-7",
			})]: "room-7",
		},
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {
			source: null,
		},
		items: [
			itemFn("owner", "origin", boardFn(1, 1)),
			itemFn(
				"source",
				"log",
				scope === "board"
					? boardFn(0, 1)
					: {
							scope: "input",
							ownerItemId: "owner",
							executionUid: readItemLineUseUidFn({
								type: "production",
								uid: "line:owner",
							}),
							inputIndex: 0,
						},
			),
			itemFn("other", "log", {
				scope: "input",
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:owner",
				}),
				inputIndex: 0,
			}),
			itemFn("child", "permit", {
				scope: "input",
				ownerItemId: "source",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:passive",
				}),
				inputIndex: 0,
			}),
			itemFn("lease", "permit", {
				scope: "delivery",
				phase: "returning",
				generation: 0,
				origin: boardFn(1, 0),
				returnFrom: boardFn(0, 0),
				remainingDurationMs: 100,
			}),
			itemFn(
				"other-space",
				"blocker",
				boardFn(
					0,
					1,
					readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
				),
			),
		],
	});
};

it.each([
	"input",
	"board",
] as const)(
	"returns %s identities in draft order without taking delivery leases or losing passive state",
	(scope) => {
		const runtime = fixtureFn(scope);
		const before = structuredClone(runtime);
		const source = runtime.items[1]!;
		let revisions = 0;
		Effect.runSync(
			Effect.gen(function* () {
				expect(
					(yield* checkRuntimeFx({
						runtime,
					})).issues,
				).toEqual([]);
				const first = yield* (scope === "input" ? placeRuntimeItemFx : relocateBoardItemFx)(
					{
						itemId: "source",
						origin: boardFn(1, 1),
						originItemId: "owner",
						runtime,
					},
				);
				expect(first.runtime.items[1]).toEqual({
					...source,
					revision: "revision:test-1",
					location: boardFn(0, 1),
				});
				expect(first.events).toEqual([
					{
						type: "item:placed",
						itemId: "source",
						itemUid: "log",
						originItemId: "owner",
						previousLocation: source.location,
						location: boardFn(0, 1),
					},
				]);
				expect(
					first.events.find((event) => event.type === "item:placed")?.previousLocation,
				).toBe(source.location);
				expect(first.runtime.items[3]).toBe(runtime.items[3]);
				expect(first.runtime.items[4]).toBe(runtime.items[4]);
				expect(first.runtime.defaultProductionByOwnerItemId).toBe(
					runtime.defaultProductionByOwnerItemId,
				);
				expect(
					(yield* checkRuntimeFx({
						runtime: first.runtime,
					})).issues,
				).toEqual([]);
				const second = yield* placeRuntimeItemFx({
					itemId: "other",
					origin: boardFn(1, 1),
					originItemId: "owner",
					runtime: first.runtime,
				});
				expect(second.runtime.items[2]?.location).toEqual(boardFn(2, 1));
				expect(second.runtime.items[1]).toBe(first.runtime.items[1]);
				expect(
					(yield* checkRuntimeFx({
						runtime: second.runtime,
					})).issues,
				).toEqual([]);
			}).pipe(
				Effect.provideService(GameConfigFx, config),
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.sync(() => `test-${++revisions}`),
				),
			),
		);
		expect(revisions).toBe(2);
		expect(runtime).toEqual(before);
	},
);

it("rejects a full enabled-cell destination for buffered returns without allocating revisions", () => {
	const runtime = fixtureFn("input");
	for (let y = 0; y < 3; y++)
		for (let x = 0; x < 3; x++) {
			if ((x === 1 && (y === 0 || y === 1)) || (x === 2 && y === 2)) continue;
			runtime.items.push({
				id: `blocker:${x}:${y}`,
				item: config.itemById.get("blocker")!,
				revision: "revision:blocker",
				location: boardFn(x, y),
			});
		}
	const before = structuredClone(runtime);
	let revisions = 0;
	Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			const props = {
				itemId: "source",
				origin: boardFn(9, 9),
				originItemId: "owner",
				runtime,
			};
			const result = yield* Effect.result(placeRuntimeItemFx(props));
			expect(result._tag).toBe("Failure");
			if (result._tag === "Failure")
				expect({
					...result.failure,
				}).toEqual({
					_tag: "PlacementUnavailableError",
					itemUid: "log",
					placement: "drop",
					quantity: 1,
					remainingQuantity: 1,
					reason: "board:full",
				});
		}).pipe(
			Effect.provideService(GameConfigFx, {
				...config,
				spaces: config.spaces.map((space) => ({
					...space,
					mask: [
						{
							x: 2,
							y: 2,
						},
					],
				})),
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `test-${++revisions}`),
			),
		),
	);
	expect(revisions).toBe(0);
	expect(runtime).toEqual(before);
});
