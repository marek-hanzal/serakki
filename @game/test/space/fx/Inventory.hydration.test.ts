import type { z } from "zod";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import {
	inventoryStateFn,
	inventoryTestConfigFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import {
	referenceNames,
	referenceStateFn,
	reservedStateFn,
} from "./Inventory.hydration.test/referenceStateFn";

const admitFn = (state: z.infer<typeof StateSchema>, config: GameConfigSchema.Type) =>
	Effect.runPromise(
		readEngineAdmissionFx({
			config: prepareGameConfigFn(config),
			checkpoint: {
				sequence: 0,
				identityCursor: 10_000,
				random: [
					1,
					2,
					3,
					4,
				],
				state,
			},
		}),
	);
const expectInvalidFn = (result: Awaited<ReturnType<typeof admitFn>>) => {
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result))
		expect(result.failure).toEqual({
			code: EngineErrorCode.InvalidRuntime,
		});
};

it.each([
	"duplicate-owner",
	"invalid-instance",
	"missing-space",
	"self-contained",
] as const)("rejects corrupted saved Inventory bindings: %s", async (reason) => {
	const config = inventoryTestConfigFn(),
		state = inventoryStateFn();
	const owner = state.items[0];
	if (owner === undefined) throw new Error("Missing owner.");
	const room: z.infer<typeof StateSchema>["spaces"][number] = {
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
	expectInvalidFn(await admitFn(state, config));
});
it.each(referenceNames)("rejects a dangling Inventory reference at %s", async (reference) => {
	const { state, config } = referenceStateFn(reference, 8);
	expectInvalidFn(await admitFn(state, config));
});
it("rejects uninitialized named global references across navigation and physical origins", async () => {
	const { state, config } = reservedStateFn(8);
	expectInvalidFn(await admitFn(state, config));
});
it("accepts an initialized global room containing no Items", async () => {
	const config = inventoryTestConfigFn(),
		state = inventoryStateFn();
	state.previousSpace = state.currentSpace;
	state.currentSpace = 8;
	state.spaces.push({
		id: 8,
		ownerId: 0,
		creatingDef: U.empty,
		activeDef: U.empty,
	});
	const result = await admitFn(state, config);
	expect(Result.isSuccess(result)).toBe(true);
	if (Result.isSuccess(result))
		expect(CheckpointSchema.parse(result.success).state.spaces).toEqual(state.spaces);
});
it("rejects loading from inside an Inventory when its configured global home is absent", async () => {
	const config = inventoryTestConfigFn(),
		state = inventoryStateFn();
	const owner = state.items[0];
	if (owner === undefined) throw new Error("Missing owner.");
	state.spaces.push({
		id: 8,
		ownerId: owner.id,
		creatingDef: U.room,
		activeDef: U.room,
	});
	state.currentSpace = 8;
	config.start.currentSpaceUid = U.room;
	config.start.initialSpaceUids = [
		U.room,
	];
	expectInvalidFn(await admitFn(state, config));
});
