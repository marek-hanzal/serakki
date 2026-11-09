import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import {
	enterInventoryFx,
	inventoryStateFn,
	inventoryTestConfigFn,
} from "~test/space/support/inventoryTestConfig";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { useGameFx } from "~test/support/useGameFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	referenceNames,
	referenceStateFn,
	reservedStateFn,
} from "./Inventory.hydration.test/referenceStateFn";

const hydrateFn = (state: StateSchema.Type, config: GameConfigSchema.Type) =>
	Effect.runSync(
		fromStateFx({
			state,
		}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(config)), Effect.result),
	);

it.each([
	"duplicate-owner",
	"invalid-instance",
	"missing-space",
	"self-contained",
] as const)("rejects corrupted saved Inventory bindings: %s", (reason) => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	const room = readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId: "first",
	});
	state.items[0]!.inventories = {
		room,
	};
	state.spaceUidByInstance[room] = "room";
	if (reason === "duplicate-owner")
		state.items[1]!.inventories = {
			room,
		};
	if (reason === "invalid-instance")
		state.items[0]!.inventories = {
			room: readSpaceInstanceIdFn({
				spaceUid: "room",
				ownerItemId: "other",
			}),
		};
	if (reason === "missing-space") state.spaceUidByInstance[room] = "absent";
	if (reason === "self-contained")
		state.items[0]!.location = {
			space: room,
			position: {
				x: 0,
				y: 0,
			},
		};
	const result = hydrateFn(state, config);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result))
		expect(result.failure).toMatchObject({
			_tag: "RuntimeInvalidError",
			result: {
				issues: expect.arrayContaining([
					expect.objectContaining({
						type: "space:inventory",
						reason,
					}),
				]),
			},
		});
});

it.each(referenceNames)(
	"rejects a dangling Inventory reference at %s with its exact path",
	(reference) => {
		const space = readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "absent-owner",
		});
		const { state, config, path, itemId } = referenceStateFn(reference, space);
		const result = hydrateFn(state, config);
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result))
			expect(result.failure).toMatchObject({
				_tag: "RuntimeInvalidError",
				result: {
					issues: [
						{
							type: "space:inventory",
							space,
							path,
							...(itemId === undefined
								? {}
								: {
										itemId,
									}),
							reason:
								reference === "spaceUidByInstance"
									? "missing-owner"
									: "uninitialized-instance",
						},
					],
				},
			});
	},
);

it("rejects uninitialized named global references across navigation and physical origins", () => {
	const space = readSpaceInstanceIdFn({
		spaceUid: "uninitialized",
	});
	const { state, config } = reservedStateFn(space);
	const result = hydrateFn(state, config);
	expect(Result.isFailure(result)).toBe(true);
	if (
		!Result.isFailure(result) ||
		!("_tag" in result.failure) ||
		result.failure._tag !== "RuntimeInvalidError"
	)
		return;
	const issues = result.failure.result.issues;
	expect(
		issues.map((issue) =>
			issue.type === "space:inventory" ? issue.path.join(".") : issue.type,
		),
	).toEqual([
		"currentSpace",
		"previousSpace",
		"items.0.location.space",
		"items.1.location.space",
		"items.2.location.space",
	]);
	for (const issue of issues)
		expect(issue).toMatchObject({
			type: "space:inventory",
			space,
			reason: "uninitialized-instance",
		});
});

it("accepts an initialized global room containing no Items", () => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	state.currentSpace = readSpaceInstanceIdFn({
		spaceUid: "empty",
	});
	state.previousSpace = readSpaceInstanceIdFn({
		spaceUid: "home",
	});
	state.spaceUidByInstance[state.currentSpace] = "empty";
	expect(Result.isSuccess(hydrateFn(state, config))).toBe(true);
});

it("rejects loading from inside an Inventory when its configured global home is absent", () => {
	const config = inventoryTestConfigFn();
	const inside = Effect.runSync(
		enterInventoryFx("first").pipe(
			useGameFx({
				config,
				state: inventoryStateFn(),
			}),
		),
	);
	const state = fromRuntimeFn({
		runtime: inside,
	});
	// The new home definition already exists in this save as an Inventory, not as a global.
	expect(state.spaceUidByInstance[state.currentSpace]).toBe("room");
	config.start.currentSpaceUid = "room";
	config.start.initialSpaceUids = [
		"room",
	];
	const home = readSpaceInstanceIdFn({
		spaceUid: "room",
	});

	expect(hydrateFn(state, config)).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "RuntimeInvalidError",
			result: {
				issues: [
					{
						type: "space:inventory",
						space: home,
						path: [
							"spaceUidByInstance",
							home,
						],
						reason: "uninitialized-instance",
					},
				],
			},
		},
	});
});
