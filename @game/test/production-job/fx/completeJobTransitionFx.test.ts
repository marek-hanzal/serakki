import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { JobTestUids as U, outputJobConfigFn } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import type { z } from "zod";

const R = {
	blocker: 201,
	outputA: 202,
	outputB: 203,
} as const;
const rollFn = (
	itemUid: number,
): z.input<typeof OutcomeRollsSchema> & {
	weight: number;
} => ({
	type: "roll" as const,
	weight: 1,
	roll: [
		{
			chance: 100,
			outcome: [
				{
					subject: "item" as const,
					type: "item" as const,
					itemUid,
					placement: "random" as const,
					quantity: {
						min: 1,
						max: 3,
					},
				},
			],
		},
	],
});
/** Two equally weighted random output sets on a 3x2 home Board. */
const configFn = (
	board: readonly (readonly [
		itemUid: number,
		x: number,
		y: number,
	])[],
) => {
	const authored = outputJobConfigFn({
		size: {
			width: 3,
			height: 2,
		},
		items: [
			{
				uid: R.blocker,
			},
			{
				uid: R.outputA,
			},
			{
				uid: R.outputB,
			},
		],
		line: {
			outcome: {
				type: "roll-set",
				sets: [
					rollFn(R.outputA),
					rollFn(R.outputB),
				],
			},
		},
	});
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Random completion fixture lost its home.");
	home.board = board.map(([itemUid, x, y]) => ({
		itemUid,
		x,
		y,
	}));
	return prepareGameConfigFn(authored);
};

it.effect(
	"continues one shared stream across issued Jobs and replays the same complete checkpoint without per-Job seeds",
	() =>
		Effect.gen(function* () {
			const config = configFn([
				[
					U.forge,
					0,
					0,
				],
			]);
			const seed = (yield* createStartedEngineFixtureFx({
				config,
			})).readCheckpointFn();
			const owner = seed.state.items[0];
			if (owner === undefined) throw new Error("Random completion fixture lost its owner.");
			const run = Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config,
					initial: {
						kind: "restore",
						checkpoint: seed,
					},
				});
				engine.resultFn(engine.startLineFn(owner.id, U.line));
				const firstJob = engine.readCheckpointFn().state.jobs[0];
				engine.resultFn(engine.advanceFn(10));
				const first = engine.readCheckpointFn();
				const outputs = first.state.items.filter(({ id }) => id !== owner.id);
				expect(outputs).toHaveLength(1);
				expect(outputs[0]).toMatchObject({
					itemUid: R.outputA,
					location: {
						position: {
							x: 1,
							y: 0,
						},
					},
				});
				expect(first.random).not.toEqual(seed.random);
				for (const item of outputs) engine.resultFn(engine.removeFn(item.id));
				engine.resultFn(engine.startLineFn(owner.id, U.line));
				const second = engine.readCheckpointFn();
				expect(second.state.jobs[0]?.id).not.toBe(firstJob?.id);
				expect(second.random).toEqual(first.random);
				engine.resultFn(engine.advanceFn(10));
				const final = engine.readCheckpointFn();
				expect(final.state.jobs).toEqual([]);
				expect(final.state.items.length).toBeGreaterThan(1);
				expect(final.random).not.toEqual(second.random);
				return {
					first,
					second,
					final,
				};
			});
			expect(yield* run).toEqual(yield* run);
		}),
);

it.effect(
	"keeps paid work while accepted blocked completion consumes its ordinary shared RNG draws",
	() =>
		Effect.gen(function* () {
			const engine = yield* createStartedEngineFixtureFx({
				config: configFn([
					[
						U.forge,
						0,
						0,
					],
					...[
						[
							1,
							0,
						],
						[
							2,
							0,
						],
						[
							0,
							1,
						],
						[
							1,
							1,
						],
						[
							2,
							1,
						],
					].map(
						([x = 0, y = 0]) =>
							[
								R.blocker,
								x,
								y,
							] as const,
					),
				]),
			});
			const owner = engine
				.readCheckpointFn()
				.state.items.find(({ itemUid }) => itemUid === U.forge);
			if (owner === undefined) throw new Error("Blocked random fixture lost its owner.");
			engine.resultFn(engine.startLineFn(owner.id, U.line));
			const before = engine.readCheckpointFn();
			const blockedReply = engine.advanceFn(10);
			expect(blockedReply.outcome.kind).toBe("ok");
			expect(blockedReply.events).toEqual([]);
			const blocked = engine.readCheckpointFn();
			expect(blocked.state.items).toEqual(before.state.items);
			expect(blocked.state.jobs[0]).toMatchObject({
				id: before.state.jobs[0]?.id,
				remainingMs: 0,
			});
			expect(blocked.identityCursor).toBe(before.identityCursor);
			expect(blocked.random).not.toEqual(before.random);
			for (const item of blocked.state.items.filter(({ itemUid }) => itemUid === R.blocker))
				engine.resultFn(engine.removeFn(item.id));
			engine.resultFn(engine.advanceFn());
			expect(engine.readCheckpointFn().state.jobs).toEqual([]);
			expect(engine.readCheckpointFn().state.items.length).toBeGreaterThan(1);
		}),
);
