import type { z } from "zod";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import type { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { StartTestUids } from "~test/game-start/support/startTestConfig";
import {
	loaded,
	createStateFn,
	ValidationUids as U,
	ValidationIds as I,
} from "./createRuntimeValidationFx.test/fixture";

const checkpointFn = (state: unknown) => ({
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
const invalidCases: readonly {
	name: string;
	expected: EngineErrorSchema.Type;
	changeFn: (state: z.infer<typeof StateSchema>) => void;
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
			state.spaces[0]!.activeDef = StartTestUids.missingSpace;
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
						duration: 1,
						elapsed: 1,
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
				creatingDef: StartTestUids.remote,
				activeDef: StartTestUids.remote,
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
				creatingDef: StartTestUids.remote,
				activeDef: StartTestUids.remote,
			});
			state.items[0]!.location.space = I.ownedSpace;
		},
	},
];
it.each(invalidCases)(
	"rejects $name independently of earlier admissions",
	async ({ changeFn, expected }) => {
		const initial = createStateFn(),
			state = structuredClone(initial);
		changeFn(state);
		const before = structuredClone(state);
		const first = await Effect.runPromise(
			readEngineAdmissionFx({
				config: loaded,
				checkpoint: checkpointFn(initial),
			}),
		);
		expect(Result.isSuccess(first)).toBe(true);
		for (let attempt = 0; attempt < 2; attempt++) {
			const result = await Effect.runPromise(
				readEngineAdmissionFx({
					config: loaded,
					checkpoint: checkpointFn(state),
				}),
			);
			expect(Result.isFailure(result)).toBe(true);
			if (Result.isFailure(result)) expect(result.failure).toEqual(expected);
		}
		expect(state).toEqual(before);
		const valid = await Effect.runPromise(
			readEngineAdmissionFx({
				config: loaded,
				checkpoint: checkpointFn(initial),
			}),
		);
		expect(Result.isSuccess(valid)).toBe(true);
		if (Result.isSuccess(valid))
			expect(CheckpointSchema.parse(valid.success).state).toEqual({
				...initial,
				entrySeen: false,
			});
	},
);
it("preserves valid canonical row order without borrowing another Catalog's admission", async () => {
	const state = createStateFn();
	state.items.reverse();
	state.atmosphereBySpace = {
		[I.space]: {
			atmosphereUid: loaded.atmospheres[0]!.uid,
		},
	};
	const admitted = await Effect.runPromise(
		readEngineAdmissionFx({
			config: loaded,
			checkpoint: checkpointFn(state),
		}),
	);
	expect(Result.isSuccess(admitted)).toBe(true);
	if (Result.isSuccess(admitted))
		expect(CheckpointSchema.parse(admitted.success).state.items.map((item) => item.id)).toEqual(
			state.items.map((item) => item.id),
		);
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
	const rejected = await Effect.runPromise(
		readEngineAdmissionFx({
			config: different,
			checkpoint: checkpointFn(state),
		}),
	);
	expect(Result.isFailure(rejected)).toBe(true);
	if (Result.isFailure(rejected))
		expect(rejected.failure).toMatchObject({
			code: EngineErrorCode.RuntimeInvalidError,
		});
});
it("rejects a public invalid write without changing checkpoint or committing facts", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const state = createStateFn();
				const fixture = yield* createEngineFixtureFx({
					config: loaded,
					initial: {
						kind: "restore",
						checkpoint: {
							sequence: 7,
							identityCursor: 20_000,
							random: [
								1,
								2,
								3,
								4,
							],
							state,
						},
					},
				});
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
		),
	);
});
