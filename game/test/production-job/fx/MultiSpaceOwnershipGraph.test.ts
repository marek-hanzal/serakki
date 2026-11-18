import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const M = {
	permit: 201,
	ingot: 202,
	blocker: 203,
	enabled: 5105,
} as const;

const createConfig = () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];

	const localLogicFn = (firstUid: number) =>
		({
			conditions: [
				...timeConditions({
					daytime: firstUid,
					daytimeRuleSet: firstUid + 1,
					nighttime: firstUid + 2,
					nighttimeRuleSet: firstUid + 3,
				}).conditions,
				{
					uid: firstUid + 4,
					title: "enable gate",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: firstUid + 5,
						title: "enable gate",
						children: [
							{
								type: "range",
								min: 1,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: M.permit,
									},
								},
								not: false,
							},
						],
						not: false,
					},
				},
			],
		}) satisfies Pick<ItemSchema.Type, "conditions">;

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[M.permit]: {
				...base.items[U.tool],
				uid: M.permit,
				title: "Permit",
				description: "Dependency left behind in the original space.",

				...localLogicFn(5201),
			},
			[M.ingot]: {
				...base.items[U.tool],
				uid: M.ingot,
				title: "Ingot",
				description: "Completion outcome.",

				...localLogicFn(5301),
			},
			[M.blocker]: {
				...base.items[U.tool],
				uid: M.blocker,
				title: "Blocker",
				description: "Fills destination capacity.",

				...localLogicFn(5401),
			},
			[U.forge]: {
				...forge,
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						runWhile: M.enabled,
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													subject: "item" as const,
													type: "item" as const,
													itemUid: M.ingot,
													quantity: {
														min: 1,
														max: 1,
													},
													placement: "drop",
												},
											],
										},
									],
								},
							],
						},
						uid: production.uid,
					})),
				},

				...localLogicFn(5101),
			},
		},
	});
};

const prepareTravelFx = Effect.fn(function* () {
	const config = createConfig();
	config.start.initialSpaceUids = [
		U.home,
		U.remote,
	];
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Travel work fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		...Array.from(
			{
				length: 6,
			},
			(_, index) => ({
				itemUid: U.water,
				x: 1 + (index % 3),
				y: Math.floor(index / 3),
			}),
		),
		{
			itemUid: U.tool,
			x: 4,
			y: 1,
		},
		{
			itemUid: U.tool,
			x: 0,
			y: 1,
		},
		{
			itemUid: M.permit,
			x: 4,
			y: 0,
		},
	];
	const engine = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(config),
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const initial = engine.readCheckpointFn();
	const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
	const remote = initial.state.spaces.find(
		({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
	);
	if (owner === undefined || remote === undefined)
		throw new Error("Travel work fixture lost its owners.");
	expect(
		engine.commandFn({
			op: "production.start",
			payload: {
				origin: {
					kind: "tool",
				},
				ownerItemId: owner.id,
				productionUid: U.line,
			},
		}).outcome.kind,
	).toBe("ok");
	expect(
		engine.commandFn({
			op: "simulation.advance",
			payload: {
				steps: 4,
			},
		}).outcome.kind,
	).toBe("ok");
	expect(
		engine.commandFn({
			op: "studio.relocateItem",
			payload: {
				itemId: owner.id,
				location: {
					space: remote.id,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		}).outcome.kind,
	).toBe("ok");
	expect(
		engine.commandFn({
			op: "studio.showSpace",
			payload: {
				space: remote.id,
			},
		}).outcome.kind,
	).toBe("ok");
	return {
		engine,
		remote: remote.id,
	};
});
it("pauses after travel when a local dependency remains in the original space", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine } = yield* prepareTravelFx();
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 6,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toMatchObject([
					{
						remainingMs: 600,
					},
				]);
			}),
		),
	);
});
it("resumes with a destination dependency and places output there without moving Board tools", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, remote } = yield* prepareTravelFx();
				expect(
					engine.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: M.permit,
							origin: {
								space: remote,
								position: {
									x: 4,
									y: 1,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 6,
						},
					}).outcome.kind,
				).toBe("ok");
				const { state } = engine.readCheckpointFn();
				expect(state.jobs).toEqual([]);
				expect(
					state.items.some(
						({ itemUid, location }) => itemUid === M.ingot && location.space === remote,
					),
				).toBe(true);
				expect(
					state.items.some(
						({ itemUid, location }) => itemUid === M.ingot && location.space !== remote,
					),
				).toBe(false);
				expect(
					state.items.some(
						({ itemUid, location }) => itemUid === U.tool && location.space === remote,
					),
				).toBe(false);
			}),
		),
	);
});
