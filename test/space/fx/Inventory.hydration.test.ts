import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import {
	enterInventoryFx,
	inventoryStateFn,
	inventoryCheckpointFn,
	inventoryTestConfigFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { useGameFx } from "~test/support/useGameFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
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
	const owner = state.items[0]!;
	const room: StateSchema.Type["spaces"][number] = {
		id: 8,
		ownerId: owner.id,
		creatingDef: U.room,
		activeDef: U.room,
	};
	state.spaces.push(room);
	if (reason === "duplicate-owner")
		state.spaces.push({
			...room,
			id: 9,
		});
	if (reason === "invalid-instance")
		state.spaces.push({
			...room,
			creatingDef: U.room7,
		});
	if (reason === "missing-space") room.activeDef = 28;
	if (reason === "self-contained")
		owner.location = {
			space: room.id,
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
		const space = 8;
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
								reference === "spaces" ? "missing-owner" : "uninitialized-instance",
						},
					],
				},
			});
	},
);

it("rejects uninitialized named global references across navigation and physical origins", () => {
	const space = 8;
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
	state.previousSpace = state.currentSpace;
	state.currentSpace = 8;
	state.spaces.push({
		id: state.currentSpace,
		ownerId: 0,
		creatingDef: U.empty,
		activeDef: U.empty,
	});
	expect(Result.isSuccess(hydrateFn(state, config))).toBe(true);
});

it("rejects loading from inside an Inventory when its configured global home is absent", () => {
	const config = inventoryTestConfigFn();
	const checkpoint = inventoryCheckpointFn();
	const owner = checkpoint.state.items[0]!;
	const saved = Effect.runSync(
		Effect.gen(function* () {
			yield* enterInventoryFx(owner.id);
			return yield* (yield* RuntimeStoreFx).readCheckpoint;
		}).pipe(
			useGameFx({
				config,
				checkpoint,
			}),
		),
	);
	const state = saved.state;
	// The new home definition already exists in this save as an Inventory, not as a global.
	expect(state.spaces.find(({ id }) => id === state.currentSpace)).toMatchObject({
		ownerId: owner.id,
		creatingDef: U.room,
		activeDef: U.room,
	});
	config.start.currentSpaceUid = U.room;
	config.start.initialSpaceUids = [
		U.room,
	];
	expect(hydrateFn(state, config)).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "RuntimeInvalidError",
			result: {
				issues: [
					{
						type: "space:inventory",
						space: state.currentSpace,
						path: [
							"spaces",
						],
						reason: "uninitialized-instance",
					},
				],
			},
		},
	});
});
