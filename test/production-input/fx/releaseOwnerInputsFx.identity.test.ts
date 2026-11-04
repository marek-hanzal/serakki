import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

const baseItem = ({ id }: { id: string }) => ({
	ui: "simple-production",
	trigger: "open",
	uid: id,
	progress: "default",

	title: id,
	description: id,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const materialInput = (itemId: string) => ({
	type: "materials" as const,
	query: {
		distance: "far" as const,
		selector: {
			type: "item" as const,
			itemUid: itemId,
		},
	},
	quantity: 3,
	mode: "reserve" as const,
});

const config = GameConfigSchema.parse({
	materials: [
		"outer",
		"worker",
		"payload",
		"material",
		"blocker",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:release-owner-inputs",
		title: "Release owner inputs",
		board: {
			width: 2,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		outer: {
			...constantConditions,
			...baseItem({
				id: "outer",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:outer",
					title: "Outer",
					description: "Outer",
					input: [
						materialInput("worker"),
						materialInput("worker"),
						{
							...materialInput("material"),
							quantity: 3,
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:outer",
						lineUid: "line:outer",
						runtimeMs: 1_000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		worker: {
			...constantConditions,
			...baseItem({
				id: "worker",
			}),
			lines: [
				{
					...constantLineConditions,
					uid: "line:worker",
					title: "Worker",
					description: "Worker",
					input: [
						materialInput("payload"),
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:worker",
						lineUid: "line:worker",
						runtimeMs: 1_000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		payload: {
			...constantConditions,
			...baseItem({
				id: "payload",
			}),
			lines: [],
		},
		material: {
			...constantConditions,
			...baseItem({
				id: "material",
			}),
			lines: [],
		},
		blocker: {
			...constantConditions,
			...baseItem({
				id: "blocker",
			}),
			lines: [],
		},
	},
	spaces: [
		{
			uid: "room-2",
			title: "room-2",
			width: 2,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "home",
			title: "home",
			width: 2,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const boardOwner = {
	id: "runtime:outer",
	itemUid: "outer",
	location: {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "room-2",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},
};

const inputItem = ({
	id,
	inputIndex,
	itemUid,
	ownerItemId = boardOwner.id,
}: {
	id: string;
	inputIndex: number;
	itemUid: string;
	ownerItemId?: string;
}) => ({
	id,
	itemUid,
	location: {
		scope: "input" as const,
		ownerItemId,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: ownerItemId === boardOwner.id ? "line:outer" : "line:worker",
		}),
		inputIndex,
	},
});

const runRemoveFx = (state: StateSchema.Type) =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const index = yield* RuntimeItemIndexFx;
		index.readPopulationFn(before.items);
		const owner = before.items.find((item) => item.id === boardOwner.id);
		if (owner === undefined) {
			return yield* Effect.die(new Error("Expected outer owner."));
		}
		const attempt = yield* Effect.result(
			removeRuntimeItemForTestFx({
				itemId: owner.id,
				revision: owner.revision,
			}),
		);
		const store = yield* RuntimeStoreFx;
		const transition = yield* store.read;
		return {
			after: transition.runtime,
			attempt,
			before,
			events: transition.events,
		};
	}).pipe(
		useGameFx({
			config,
			state,
		}),
	);

describe("releaseOwnerInputsFx existing identity", () => {
	it("preserves a buffered identity beside an existing same-definition identity", () => {
		const state = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
				[readSpaceInstanceIdFn({
					spaceUid: "room-2",
				})]: "room-2",
			},
			items: [
				boardOwner,
				{
					...inputItem({
						id: "runtime:buffered-material",
						inputIndex: 2,
						itemUid: "material",
					}),
				},
				{
					id: "runtime:material:existing",
					itemUid: "material",
					location: {
						scope: "board" as const,
						space: readSpaceInstanceIdFn({
							spaceUid: "room-2",
						}),
						position: {
							x: 1,
							y: 0,
						},
					},
				},
			],
			jobQueue: [],
			jobs: [],
		} satisfies StateSchema.Type;
		const result = Effect.runSync(runRemoveFx(state));

		expect(Result.isSuccess(result.attempt)).toBe(true);
		expect(result.after.items).toHaveLength(2);
		expect(
			result.after.items.find((item) => item.id === "runtime:buffered-material")?.location,
		).toEqual(boardOwner.location);
		expect(
			result.after.items.find((item) => item.id === "runtime:material:existing")?.location,
		).toEqual({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
			position: {
				x: 1,
				y: 0,
			},
		});
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: GameEventEnumSchema.enum.ItemPlaced,
				itemId: "runtime:buffered-material",
			}),
		);
	});
});

it("preserves one impure buffered root and its passive subtree", () => {
	const state = {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
			[readSpaceInstanceIdFn({
				spaceUid: "room-2",
			})]: "room-2",
		},
		items: [
			boardOwner,
			inputItem({
				id: "runtime:worker",
				inputIndex: 0,
				itemUid: "worker",
			}),
			inputItem({
				id: "runtime:payload",
				inputIndex: 0,
				itemUid: "payload",
				ownerItemId: "runtime:worker",
			}),
		],
		jobQueue: [],
		jobs: [],
	} satisfies StateSchema.Type;
	const result = Effect.runSync(runRemoveFx(state));

	expect(Result.isSuccess(result.attempt)).toBe(true);
	const worker = result.after.items.find((item) => item.id === "runtime:worker");
	expect(worker).toMatchObject({
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	expect(result.after.items.find((item) => item.id === "runtime:payload")).toMatchObject({
		location: {
			scope: "input",
			ownerItemId: "runtime:worker",
		},
	});
	expect(result.events).toEqual([
		{
			type: GameEventEnumSchema.enum.ItemDisappeared,
			space: boardOwner.location.space,
			itemId: boardOwner.id,
			itemUid: boardOwner.itemUid,
			location: boardOwner.location,
		},
		{
			type: GameEventEnumSchema.enum.ItemPlaced,
			itemId: "runtime:worker",
			itemUid: "worker",
			originItemId: boardOwner.id,
			previousLocation: {
				scope: "input",
				ownerItemId: boardOwner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:outer",
				}),
				inputIndex: 0,
			},
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room-2",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			type: GameEventEnumSchema.enum.ItemRemoved,
			snapshot: result.before.items.find((item) => item.id === boardOwner.id),
		},
	]);
});

it("rolls back the whole removal when one impure root has no exclusive cell", () => {
	const state = {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
			[readSpaceInstanceIdFn({
				spaceUid: "room-2",
			})]: "room-2",
		},
		items: [
			boardOwner,
			inputItem({
				id: "runtime:worker:a",
				inputIndex: 0,
				itemUid: "worker",
			}),
			inputItem({
				id: "runtime:worker:b",
				inputIndex: 1,
				itemUid: "worker",
			}),
			{
				id: "runtime:board-blocker",
				itemUid: "blocker",
				location: {
					scope: "board" as const,
					space: readSpaceInstanceIdFn({
						spaceUid: "room-2",
					}),
					position: {
						x: 1,
						y: 0,
					},
				},
			},
			{
				id: "runtime:other-space-blocker",
				itemUid: "blocker",
				location: {
					scope: "board" as const,
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		],
		jobQueue: [],
		jobs: [],
	} satisfies StateSchema.Type;
	const result = Effect.runSync(runRemoveFx(state));

	expect(Result.isFailure(result.attempt)).toBe(true);
	if (Result.isFailure(result.attempt)) {
		expect(result.attempt.failure).toMatchObject({
			_tag: "PlacementUnavailableError",
		});
	}
	expect(result.after).toEqual(result.before);
	expect(result.events).toEqual([]);
});
