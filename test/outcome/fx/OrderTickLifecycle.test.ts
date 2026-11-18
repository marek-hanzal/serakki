import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { configFn, productionUid, OrderTestUids as O } from "./OrderOutcome.test/fixture";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const setupFx = Effect.fn(function* (config: ReturnType<typeof configFn>) {
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Order Tick fixture has no home.");
	home.board = [
		{
			itemUid: U.water,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.tool,
			x: 0,
			y: 1,
		},
		{
			itemUid: U.forge,
			x: 1,
			y: 0,
		},
		{
			itemUid: U.forge,
			x: 2,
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
	const near = initial.state.items.find(
		({ itemUid, location }) => itemUid === U.forge && location.position.x === 1,
	);
	const ticket = initial.state.items.find(({ itemUid }) => itemUid === U.tool);
	if (near === undefined || ticket === undefined)
		throw new Error("Order Tick fixture lost its roles.");
	return {
		engine,
		initial,
		near,
		ticket,
	};
});

it("defers a self-ordering zero-duration Job to one completion per Tick cohort", async () => {
	const config = configFn();
	const line = config.items[U.forge].production!.lines.find(({ uid }) => uid === productionUid)!;
	config.items[U.water].interval = undefined;
	line.runtimeMs = 0;
	line.input = [];
	line.outcome = {
		type: "sequence",
		outcome: [
			{
				type: "order",
				target: {
					type: "self",
				},
				productionUid,
			},
		],
	};
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, initial, near } = yield* setupFx(config);
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: near.id,
							productionUid,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().identityCursor).toBe(initial.identityCursor + 1);
				for (let index = 0; index < 2; index++) {
					const reply = engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					expect(reply.outcome.kind).toBe("ok");
					const current = engine.readCheckpointFn();
					expect(current.identityCursor).toBe(initial.identityCursor + index + 2);
					expect(current.state.jobs).toEqual([
						{
							id: initial.identityCursor + index + 2,
							ownerItemId: near.id,
							productionUid,
							durationMs: 0,
							remainingMs: 0,
						},
					]);
					expect(
						z
							.array(
								z
									.object({
										type: z.string(),
									})
									.catchall(z.unknown()),
							)
							.parse(reply.events)
							.filter(({ type }) => type === "job:completed"),
					).toHaveLength(1);
				}
			}),
		),
	);
});

it("lets a ticket Interval order one factory, consume itself without charging timed work again", async () => {
	const config = configFn();
	config.items[U.water].interval = undefined;
	config.items[U.tool].interval = [
		{
			uid: O.orders,
			intervalMs: 100,
			type: "sequence",
			outcome: [
				{
					type: "order",
					target: {
						type: "query",
						itemUid: U.forge,
						distance: "any",
					},
					productionUid,
				},
				{
					type: "remove",
				},
			],
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, ticket } = yield* setupFx(config);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const started = engine.readCheckpointFn();
				expect(started.state.items.some(({ id }) => id === ticket.id)).toBe(false);
				expect(started.state.jobs).toMatchObject([
					{
						productionUid,
						durationMs: 500,
						remainingMs: 500,
					},
				]);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toMatchObject([
					{
						id: started.state.jobs[0]?.id,
						remainingMs: 400,
					},
				]);
			}),
		),
	);
});
