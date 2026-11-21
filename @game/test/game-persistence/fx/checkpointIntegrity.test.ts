import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { encodeEngineMessageFn } from "~/engine-worker/fn/encodeEngineMessageFn";
import type { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { config, createCheckpointFn, IntegrityUids as U } from "./checkpointIntegrity.test/fixture";

const invalid = {
	code: EngineErrorCode.InvalidRuntime,
};
const issuesFn = (...issues: readonly unknown[]) => ({
	code: EngineErrorCode.RuntimeInvalidError,
	result: {
		issues,
	},
});
const cases: readonly {
	readonly name: string;
	readonly changeFn: (checkpoint: CheckpointSchema.Type) => void;
	readonly expected: EngineErrorSchema.Type;
}[] = [
	{
		name: "a paid Job without a living owner",
		changeFn: ({ state }) => {
			state.jobs[0]!.ownerItemId = 999;
		},
		expected: issuesFn({
			type: "job:owner-missing",
			jobId: 7,
			ownerItemId: 999,
		}),
	},
	{
		name: "a paid Job whose line its owner does not have",
		changeFn: ({ state }) => {
			state.jobs[0]!.productionUid = 999;
		},
		expected: issuesFn({
			type: "job:line-missing",
			jobId: 7,
			ownerItemId: 2,
			productionUid: 999,
		}),
	},
	{
		name: "remaining Job time above its paid duration",
		changeFn: ({ state }) => {
			state.jobs[0]!.remainingMs = 778;
		},
		expected: issuesFn({
			type: "job:time-invalid",
			jobId: 7,
			durationMs: 777,
			remainingMs: 778,
			reason: "remaining-exceeds-duration",
		}),
	},
	{
		name: "two distinct paid Jobs on one owner",
		changeFn: (checkpoint) => {
			checkpoint.identityCursor = 8;
			checkpoint.state.jobs.push({
				...checkpoint.state.jobs[0]!,
				id: 8,
			});
		},
		expected: invalid,
	},
	{
		name: "an Inventory owned by a revision identity",
		changeFn: (checkpoint) => {
			checkpoint.identityCursor = 8;
			checkpoint.state.spaces.push({
				id: 8,
				ownerId: 3,
				creatingDef: U.inventory,
				activeDef: U.inventory,
			});
		},
		expected: invalid,
	},
	{
		name: "a schedule on an Item without Intervals",
		changeFn: ({ state }) => {
			state.items[1]!.schedule = {};
		},
		expected: issuesFn({
			type: "item:schedule",
			itemId: 5,
			reason: "unexpected-state",
		}),
	},
	{
		name: "a scheduled Item without its saved schedule",
		changeFn: ({ state }) => {
			delete state.items[0]!.schedule;
		},
		expected: issuesFn({
			type: "item:schedule",
			itemId: 2,
			reason: "missing-state",
		}),
	},
	{
		name: "wide coordinates aliasing a real cell",
		changeFn: ({ state }) => {
			for (const item of state.items)
				item.location.position = {
					x: 256,
					y: 0,
				};
		},
		expected: issuesFn(
			...[
				2,
				5,
			].map((itemId) => ({
				type: "location:unavailable",
				itemId,
				location: {
					space: 1,
					position: {
						x: 256,
						y: 0,
					},
				},
			})),
			{
				type: "location:occupied",
				itemIds: [
					2,
					5,
				],
				location: {
					space: 1,
					position: {
						x: 256,
						y: 0,
					},
				},
			},
		),
	},
];

// A corrupt save must never load into a world that re-issues live identities,
// keeps orphan or duplicate-owner Jobs, or folds wide coordinates onto real cells.
it.each(cases)("refuses a checkpoint with $name", async ({ changeFn, expected }) => {
	const admitFx = (checkpoint: unknown) =>
		readEngineAdmissionFx({
			config,
			checkpoint,
		});
	const valid = await Effect.runPromise(admitFx(createCheckpointFn()));
	expect(Result.isSuccess(valid)).toBe(true);
	const checkpoint = createCheckpointFn();
	changeFn(checkpoint);
	const result = await Effect.runPromise(admitFx(checkpoint));
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result)) expect(result.failure).toEqual(expected);
});

it("refuses to encode checkpoints with Job times beyond the exact integer range", () => {
	const checkpoint = createCheckpointFn();
	const job = checkpoint.state.jobs[0];
	if (job === undefined) throw new Error("Expected a running Job in the checkpoint.");
	job.durationMs = Number.MAX_SAFE_INTEGER + 1;
	job.remainingMs = job.durationMs;
	expect(
		encodeEngineMessageFn({
			config: readCoreGameConfigFn(config),
			preferences: {
				simpleMode: false,
				cheats: false,
			},
			initial: {
				kind: "restore",
				checkpoint,
			},
		}).ok,
	).toBe(false);
	expect(
		encodeEngineMessageFn({
			op: Skb3.Query["checkpoint.validate"],
			payload: {
				checkpoint,
			},
		}).ok,
	).toBe(false);
});

it("refuses to encode a fractional Counter in a checkpoint", () => {
	const checkpoint = createCheckpointFn();
	const owner = checkpoint.state.items[0];
	if (owner === undefined) throw new Error("Expected a Counter owner.");
	owner.counters = {
		[U.charge]: {
			value: 8.5,
			min: 0,
			max: 10,
		},
	};
	expect(
		encodeEngineMessageFn({
			op: Skb3.Query["checkpoint.validate"],
			payload: {
				checkpoint,
			},
		}).ok,
	).toBe(false);
});
