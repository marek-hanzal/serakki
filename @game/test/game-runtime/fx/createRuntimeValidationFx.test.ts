// long-file: 355 lines; one admission table plus its acceptance and canonical-order counterparts.
import type { z } from "zod";
import { Effect, Result } from "effect";
import { expect, it } from "@effect/vitest";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { restoreEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import type { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import {
	loaded,
	createStateFn,
	createValidationConfigFn,
	ValidationUids as U,
	ValidationIds as I,
} from "./createRuntimeValidationFx.test/fixture";

const checkpointFn = (state: z.infer<typeof StateSchema>): CheckpointSchema.Type => ({
	sequence: 7,
	identityCursor: 20_000,
	random: [
		1,
		2,
		3,
		4,
	],
	state,
});
const ownedFn = (id: number = I.ownedSpace) => ({
	id,
	ownerId: I.first,
	creatingDef: U.remote,
	activeDef: U.remote,
});
const invalidCases: readonly {
	name: string;
	expected: EngineErrorSchema.Type;
	changeFn: (state: z.infer<typeof StateSchema>) => void;
	config?: GameConfig;
}[] = [
	{
		name: "Counter above captured maximum",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			const item = state.items[0];
			if (item?.counters === undefined) throw new Error("Missing Counters.");
			item.counters[U.energy].value = 11;
		},
	},
	{
		name: "timer phase beyond its period",
		expected: {
			code: EngineErrorCode.RuntimeInvalidError,
			result: {
				issues: [
					{
						type: "item:schedule",
						itemId: I.first,
						reason: "invalid-phase",
					},
				],
			},
		},
		changeFn: (state) => {
			const item = state.items[0];
			if (item?.schedule === undefined) throw new Error("Missing timer.");
			item.schedule[U.interval].remainingMs = 101;
		},
	},
	{
		name: "uninitialized physical origin",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.items[0]!.location.space = I.missing;
		},
	},
	{
		name: "occupied cell",
		expected: {
			code: EngineErrorCode.RuntimeInvalidError,
			result: {
				issues: [
					{
						type: "location:occupied",
						itemIds: [
							I.first,
							I.second,
						],
						location: {
							space: I.space,
							position: {
								x: 1,
								y: 0,
							},
						},
					},
				],
			},
		},
		changeFn: (state) => {
			state.items[0]!.location = state.items[1]!.location;
		},
	},
	{
		name: "missing active definition",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.spaces[0]!.activeDef = U.missingSpace;
		},
	},
	{
		name: "missing Space registry",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.spaces = [];
		},
	},
	{
		name: "missing Atmosphere",
		expected: {
			code: EngineErrorCode.RuntimeInvalidError,
			result: {
				issues: [
					{
						type: "atmosphere:state",
						space: I.space,
					},
				],
			},
		},
		changeFn: (state) => {
			state.atmosphereBySpace = {
				[I.space]: {
					atmosphereUid: 9998,
				},
			};
		},
	},
	{
		name: "completed Atmosphere transition still retained",
		expected: {
			code: EngineErrorCode.RuntimeInvalidError,
			result: {
				issues: [
					{
						type: "atmosphere:state",
						space: I.space,
					},
				],
			},
		},
		changeFn: (state) => {
			state.atmosphereBySpace = {
				[I.space]: {
					atmosphereUid: loaded.atmospheres[0]!.uid,
					transition: {
						fromAtmosphereUid: loaded.atmospheres[0]!.uid,
						durationMs: 60_000,
						elapsedMs: 60_000,
					},
				},
			};
		},
	},
	{
		name: "uninitialized current Space",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.currentSpace = I.missing;
		},
	},
	{
		name: "uninitialized previous Space",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.previousSpace = I.missing;
		},
	},
	{
		name: "duplicate identity",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.items.push({
				...state.items[0]!,
			});
		},
	},
	{
		name: "missing Inventory owner",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.spaces.push({
				id: I.ownedSpace,
				ownerId: I.missing,
				creatingDef: U.remote,
				activeDef: U.remote,
			});
		},
	},
	{
		name: "self-contained Inventory owner",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.spaces.push({
				id: I.ownedSpace,
				ownerId: I.first,
				creatingDef: U.remote,
				activeDef: U.remote,
			});
			state.items[0]!.location.space = I.ownedSpace;
		},
	},
	{
		name: "two Inventories of one owner and template",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.spaces.push(ownedFn(), ownedFn(I.ownedSpace + 1));
		},
	},
	{
		name: "one Space identity with conflicting creating definitions",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.spaces.push(ownedFn(), {
				...ownedFn(),
				creatingDef: U.empty,
			});
		},
	},
	{
		name: "a current Inventory whose configured global home is absent",
		expected: {
			code: EngineErrorCode.InvalidRuntime,
		},
		changeFn: (state) => {
			state.spaces.push(ownedFn());
			state.currentSpace = I.ownedSpace;
		},
		config: createValidationConfigFn(U.remote),
	},
];
it.effect.each(invalidCases)("rejects $name", ({ changeFn, expected, config = loaded }) =>
	Effect.gen(function* () {
		const state = createStateFn();
		changeFn(state);
		const result = yield* readEngineAdmissionFx({
			config,
			checkpoint: checkpointFn(state),
		});
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result)) expect(result.failure).toEqual(expected);
	}),
);
it.effect("accepts an initialized global room containing no Items", () =>
	Effect.gen(function* () {
		const state = createStateFn();
		state.previousSpace = state.currentSpace;
		state.currentSpace = I.ownedSpace;
		state.spaces.push({
			id: I.ownedSpace,
			ownerId: 0,
			creatingDef: U.empty,
			activeDef: U.empty,
		});
		const result = yield* readEngineAdmissionFx({
			config: loaded,
			checkpoint: checkpointFn(state),
		});
		expect(Result.isSuccess(result)).toBe(true);
		if (Result.isSuccess(result))
			expect(CheckpointSchema.parse(result.success).state.spaces).toEqual(state.spaces);
	}),
);
it.effect("preserves valid canonical row order without borrowing another Catalog's admission", () =>
	Effect.gen(function* () {
		const state = createStateFn();
		state.items.reverse();
		state.atmosphereBySpace = {
			[I.space]: {
				atmosphereUid: loaded.atmospheres[0]!.uid,
			},
		};
		const admitted = yield* readEngineAdmissionFx({
			config: loaded,
			checkpoint: checkpointFn(state),
		});
		expect(Result.isSuccess(admitted)).toBe(true);
		if (Result.isSuccess(admitted))
			expect(
				CheckpointSchema.parse(admitted.success).state.items.map((item) => item.id),
			).toEqual(state.items.map((item) => item.id));
		const different = {
			...loaded,
			atmospheres: loaded.atmospheres.map((atmosphere) => ({
				...atmosphere,
				uid: 9998,
			})),
			spaces: loaded.spaces.map((space) => ({
				...space,
				width: 1,
				atmosphereUid: 9998,
			})),
		};
		const rejected = yield* readEngineAdmissionFx({
			config: different,
			checkpoint: checkpointFn(state),
		});
		expect(Result.isFailure(rejected)).toBe(true);
		if (Result.isFailure(rejected))
			expect(rejected.failure).toMatchObject({
				code: EngineErrorCode.RuntimeInvalidError,
			});
	}),
);
it.effect("rejects a public invalid write without changing checkpoint or committing facts", () =>
	Effect.gen(function* () {
		const state = createStateFn();
		const fixture = yield* restoreEngineFixtureFx(loaded, checkpointFn(state));
		const before = fixture.readCheckpointFn();
		const reply = fixture.commandFn({
			op: "studio.relocateItem",
			payload: {
				itemId: I.first,
				location: state.items[1]!.location,
			},
		});
		expect(reply.outcome.kind).toBe("error");
		expect(reply.events).toEqual([]);
		expect(fixture.readCheckpointFn()).toEqual(before);
	}),
);
