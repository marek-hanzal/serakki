import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readSpaceInstanceIdFn } from "~test/space/fn/readSpaceInstanceIdFn";
import { startTestConfig, StartTestUids as U } from "~test/game-start/support/startTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const nextSpaceUid = 26;
const spaceIdFn = (
	runtime: Pick<z.infer<typeof StateSchema>, "spaces">,
	spaceUid: IdSchema.Type,
) => {
	const space = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid,
	});
	if (space === undefined) throw new Error("Expected an initialized test Board");
	return space;
};
const config = {
	...startTestConfig,
	spaces: [
		...startTestConfig.spaces!.map((space) =>
			space.uid === U.remote
				? {
						...startTestConfig.spaces![0]!,
						uid: U.remote,
						title: "Remote",
					}
				: space,
		),
		{
			atmosphereUid: U.atmosphere,
			uid: nextSpaceUid,
			mask: [],
			title: "Next",
			width: 2,
			height: 1,
			board: [
				{
					itemUid: U.lens,
					x: 0,
					y: 0,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: U.start,
		initialSpaceUids: [
			U.start,
			U.remote,
		],
	},
};
const reset: OutcomeSchema.Type = {
	type: "space-reset",
	spaceUid: nextSpaceUid,
};
const item: OutcomeSchema.Type = {
	subject: "item" as const,
	type: "item",
	itemUid: U.log,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "random",
};

const setupFx = Effect.fn(function* (outcomes: OutcomeSchema.Type[]) {
	const current = GameConfigSchema.parse(structuredClone(config));
	current.items[U.tree].production = {
		lines: [
			{
				uid: 901,
				title: "Reset",
				runtimeMs: 0,
				input: [],
				ui: "default",
				outcome: {
					type: "sequence",
					outcome: outcomes,
				},
			},
			{
				uid: 902,
				title: "Initialize",
				runtimeMs: 0,
				input: [],
				ui: "default",
				outcome: {
					type: "sequence",
					outcome: [
						{
							type: "space",
							space: {
								type: "space",
								spaceUid: U.room2,
							},
						},
						{
							type: "space",
							space: {
								type: "space",
								spaceUid: U.start,
							},
						},
					],
				},
			},
			{
				uid: 903,
				title: "Named targets",
				runtimeMs: 0,
				input: [],
				ui: "default",
				outcome: {
					type: "sequence",
					outcome: [
						{
							...reset,
							targetSpaceUid: U.start,
						},
						{
							...reset,
							targetSpaceUid: U.room2,
						},
						item,
					],
				},
			},
		],
	};
	const engine = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(current),
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const before = engine.readCheckpointFn();
	const remote = spaceIdFn(before.state, U.remote),
		actor = before.state.items.find(({ location }) => location.space === remote);
	if (actor === undefined) throw new Error("Space reset fixture lost its remote actor.");
	const runFn = (productionUid: number) => {
		expect(
			engine.commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: actor.id,
					productionUid,
				},
			}).outcome.kind,
		).toBe("ok");
		const reply = engine.commandFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		expect(reply.outcome.kind).toBe("ok");
		return {
			reply,
			state: engine.readCheckpointFn().state,
			events: z
				.array(
					z
						.object({
							type: z.string(),
						})
						.catchall(z.unknown()),
				)
				.parse(reply.events),
		};
	};
	return {
		engine,
		before,
		actor,
		remote,
		runFn,
	};
});
it("resets only the outcome origin space, preserving authored item/reset order and final spawn facts", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx([
						item,
						reset,
						item,
					]),
					after = f.runFn(901);
				expect(after.state.currentSpace).toBe(f.before.state.currentSpace);
				const untouched = f.before.state.items.find(
					({ location }) => location.space === f.before.state.currentSpace,
				);
				expect(after.state.items.find(({ id }) => id === untouched?.id)).toEqual(untouched);
				expect(
					Object.fromEntries(
						after.state.spaces.map(({ id, activeDef }) => [
							id,
							activeDef,
						]),
					),
				).toEqual({
					[f.before.state.currentSpace]: U.start,
					[f.remote]: nextSpaceUid,
				});
				expect(
					after.state.items
						.filter(({ location }) => location.space === f.remote)
						.map(({ itemUid }) => itemUid),
				).toEqual([
					U.lens,
					U.log,
				]);
				expect(after.events.filter(({ type }) => type === "space:reset")).toEqual([
					{
						type: "space:reset",
						space: f.remote,
						spaceUid: nextSpaceUid,
					},
				]);
				const spawns = after.events.filter(({ type }) => type === "item:spawned");
				expect(spawns).toHaveLength(1);
				expect(after.state.items.some(({ id }) => id === spawns[0]?.itemId)).toBe(true);
			}),
		),
	);
});
it("refuses an uninitialized named target and resets initialized targets without moving the player or retargeting later outcomes", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx([
					{
						...reset,
						targetSpaceUid: U.room2,
					},
				]);
				expect(
					f.before.state.spaces.some(({ creatingDef }) => creatingDef === U.room2),
				).toBe(false);
				const refused = f.runFn(901);
				expect(refused.state.items).toEqual(f.before.state.items);
				expect(refused.state.spaces).toEqual(f.before.state.spaces);
				expect(refused.events).toEqual([]);
				const job = refused.state.jobs[0];
				if (job === undefined) throw new Error("Named reset refusal lost its ready Job.");
				expect(
					f.engine.commandFn({
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: f.actor.id,
							jobId: job.id,
						},
					}).outcome.kind,
				).toBe("ok");
				f.runFn(902);
				const after = f.runFn(903);
				const home = spaceIdFn(after.state, U.start),
					named = spaceIdFn(after.state, U.room2);
				expect(after.state.currentSpace).toBe(home);
				expect(
					Object.fromEntries(
						after.state.spaces.map(({ id, activeDef }) => [
							id,
							activeDef,
						]),
					),
				).toEqual({
					[home]: nextSpaceUid,
					[f.remote]: U.remote,
					[named]: nextSpaceUid,
				});
				expect(
					after.state.items.map(({ location, itemUid }) => [
						location.space,
						itemUid,
					]),
				).toEqual(
					expect.arrayContaining([
						[
							home,
							U.lens,
						],
						[
							f.remote,
							U.log,
						],
						[
							named,
							U.lens,
						],
					]),
				);
				expect(after.events.filter(({ type }) => type === "space:reset")).toEqual([
					{
						type: "space:reset",
						space: home,
						spaceUid: nextSpaceUid,
					},
					{
						type: "space:reset",
						space: named,
						spaceUid: nextSpaceUid,
					},
				]);
			}),
		),
	);
});
it("a missing global destination rolls back earlier placements without publishing navigation", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx([
					item,
					{
						type: "space",
						space: {
							type: "space",
							spaceUid: 999001,
						},
					},
				]);
				const after = f.runFn(901);
				expect(after.state.items).toEqual(f.before.state.items);
				expect(after.state.spaces).toEqual(f.before.state.spaces);
				expect(after.state.currentSpace).toBe(f.before.state.currentSpace);
				expect(after.state.jobs).toMatchObject([
					{
						ownerItemId: f.actor.id,
						remainingMs: 0,
					},
				]);
				expect(after.events).toEqual([]);
			}),
		),
	);
});
