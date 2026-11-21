import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { configFn, order, productionUid, OrderTestUids as O } from "./OrderOutcome.test/fixture";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const setupFx = Effect.fn(function* (
	config: ReturnType<typeof configFn>,
	outcome?: OutcomeSchema.Type[],
) {
	if (outcome !== undefined) {
		config.items[U.water].interval = undefined;
		config.items[U.water].production = {
			lines: [
				{
					uid: 801,
					title: "Order",
					input: [],
					runtimeMs: 0,
					ui: "default",
					outcome: {
						type: "sequence",
						outcome,
					},
				},
			],
		};
	}
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Order fixture lost its home.");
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
	const prepared = prepareGameConfigFn(config);
	const engine = yield* createEngineFixtureFx({
		config: prepared,
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const initial = engine.readCheckpointFn();
	const source = initial.state.items.find(({ itemUid }) => itemUid === U.water),
		ticket = initial.state.items.find(({ itemUid }) => itemUid === U.tool);
	const near = initial.state.items.find(
			({ itemUid, location }) => itemUid === U.forge && location.position.x === 1,
		),
		far = initial.state.items.find(
			({ itemUid, location }) => itemUid === U.forge && location.position.x === 2,
		);
	if (source === undefined || ticket === undefined || near === undefined || far === undefined)
		throw new Error("Order fixture lost its roles.");
	const startFn = (ownerItemId: number, uid: number) =>
		expect(
			engine.commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId,
					productionUid: uid,
				},
			}).outcome.kind,
		).toBe("ok");
	return {
		engine,
		initial,
		source,
		ticket,
		near,
		far,
		prepared,
		startFn,
	};
});
it("starts the nearest ready producer atomically and refuses missing materials without intent", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* setupFx(configFn(), [
					order,
				]);
				fixture.startFn(fixture.near.id, productionUid);
				fixture.startFn(fixture.source.id, 801);
				const before = fixture.engine.readCheckpointFn();
				expect(
					fixture.engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const after = fixture.engine.readCheckpointFn();
				expect(after.state.jobs).toMatchObject([
					{
						ownerItemId: fixture.near.id,
						productionUid,
						remainingMs: 400,
					},
					{
						ownerItemId: fixture.far.id,
						productionUid,
						remainingMs: 500,
					},
				]);
				expect(after.identityCursor).toBe(before.identityCursor + 1);
				expect(
					after.state.items.find(({ id }) => id === fixture.far.id)?.counters?.[O.coins]
						?.value,
				).toBe(5);
				expect(after.state.items.find(({ id }) => id === fixture.ticket.id)).toEqual(
					fixture.ticket,
				);
				const missing = yield* setupFx(configFn(true), [
					order,
				]);
				missing.startFn(missing.source.id, 801);
				expect(
					missing.engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const refused = missing.engine.readCheckpointFn();
				expect(refused.state.jobs).toMatchObject([
					{
						ownerItemId: missing.source.id,
						remainingMs: 0,
					},
				]);
				expect(refused.state.items).toEqual(missing.initial.state.items);
				expect(
					refused.state.jobs.some(
						({ ownerItemId }) =>
							ownerItemId === missing.near.id || ownerItemId === missing.far.id,
					),
				).toBe(false);
			}),
		),
	);
});
it("rolls ticket consumption and provisional orders back when everyone refuses or a later sibling blocks", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* setupFx(configFn(), [
					order,
					order,
					order,
				]);
				fixture.startFn(fixture.source.id, 801);
				const before = fixture.engine.readCheckpointFn();
				const reply = fixture.engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				expect(reply.events).toEqual([]);
				const after = fixture.engine.readCheckpointFn();
				expect(after.state.items).toEqual(before.state.items);
				expect(after.state.jobs).toEqual(before.state.jobs);
				expect(after.state.jobs).toMatchObject([
					{
						ownerItemId: fixture.source.id,
						remainingMs: 0,
					},
				]);
				expect(after.identityCursor).toBeGreaterThan(before.identityCursor);
			}),
		),
	);
});
it("repeats conditional Interval Orders, persists paid Jobs, and credits time only in later steps", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* setupFx(configFn());
				const reply = fixture.engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const accepted = fixture.engine.readCheckpointFn();
				expect(accepted.state.jobs).toMatchObject([
					{
						ownerItemId: fixture.near.id,
						productionUid,
						durationMs: 500,
						remainingMs: 500,
					},
				]);
				expect(accepted.state.items.find(({ id }) => id === fixture.ticket.id)).toEqual(
					fixture.ticket,
				);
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
						.filter(({ type }) => type === "job:started"),
				).toHaveLength(1);
				const restored = yield* createEngineFixtureFx({
					config: fixture.prepared,
					initial: {
						kind: "restore",
						checkpoint: accepted,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(accepted);
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const started = restored.readCheckpointFn();
				expect(started.state.jobs).toMatchObject([
					{
						ownerItemId: fixture.near.id,
						productionUid,
						durationMs: 500,
						remainingMs: 400,
					},
					{
						ownerItemId: fixture.far.id,
						productionUid,
						durationMs: 500,
						remainingMs: 500,
					},
				]);
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const next = restored.readCheckpointFn();
				expect(next.state.jobs).toHaveLength(2);
				expect(
					next.state.items.find(({ id }) => id === fixture.near.id)?.counters?.[O.coins]
						?.value,
				).toBe(5);
			}),
		),
	);
});

it("uses Chebyshev ties and reach, skips absent Counter candidates and rejects invalid recipes", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				for (const variant of [
					"diagonal",
					"tie",
					"reach",
					"absent",
				] as const) {
					const config = configFn();
					const home = config.spaces.find(({ uid }) => uid === U.home);
					if (home === undefined)
						throw new Error("Order candidate fixture lost its home.");
					home.height = 3;
					const fixture = yield* setupFx(config, [
						variant === "reach"
							? {
									...order,
									target: {
										type: "query",
										itemUid: U.forge,
										distance: "close",
									},
								}
							: order,
					]);
					const checkpoint = {
						...fixture.initial,
						state: {
							...fixture.initial.state,
							items: fixture.initial.state.items
								.map((item) => {
									if (item.id === fixture.near.id)
										return variant === "absent"
											? {
													...item,
													counters: {},
												}
											: {
													...item,
													location: {
														space: item.location.space,
														position: {
															x: 2,
															y: 2,
														},
													},
												};
									if (item.id === fixture.far.id && variant !== "absent")
										return {
											...item,
											location: {
												space: item.location.space,
												position: {
													x: variant === "tie" ? 2 : 3,
													y: 0,
												},
											},
										};
									return item;
								})
								.toReversed(),
						},
					};
					const engine = yield* createEngineFixtureFx({
						config: fixture.prepared,
						initial: {
							kind: "restore",
							checkpoint,
						},
					});
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: fixture.source.id,
								productionUid: 801,
							},
						}).outcome.kind,
					).toBe("ok");
					expect(
						engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}).outcome.kind,
					).toBe("ok");
					const final = engine.readCheckpointFn();
					if (variant === "reach")
						expect(final.state.jobs).toMatchObject([
							{
								ownerItemId: fixture.source.id,
								remainingMs: 0,
							},
						]);
					else
						expect(final.state.jobs).toMatchObject([
							{
								ownerItemId:
									variant === "diagonal" ? fixture.near.id : fixture.far.id,
								productionUid,
								remainingMs: 500,
							},
						]);
				}
				const invalid = yield* setupFx(configFn(), [
					{
						...order,
						productionUid: U.line,
					},
				]);
				invalid.startFn(invalid.source.id, 801);
				const before = invalid.engine.readCheckpointFn();
				const reply = invalid.engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome).toMatchObject({
					kind: "error",
					error: expect.arrayContaining([
						EngineErrorCode.OrderReferenceError,
						[
							Skb3.FailureField.productionUid,
							U.line,
						],
					]),
				});
				expect(invalid.engine.readCheckpointFn().state).toEqual(before.state);
			}),
		),
	);
});
it("does not substitute new or replaced targets after resolution", async () => {
	const config = configFn();
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Captured Order fixture lost its home.");
	home.height = 3;
	config.items[U.water].interactions = [
		{
			uid: 901,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.forge,
			},
			receiver: {
				type: "sequence",
				outcome: [
					{
						type: "replace",
						itemUid: U.tool,
					},
				],
			},
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* setupFx(config, [
					{
						type: "move",
					},
					{
						type: "move",
					},
					{
						type: "item",
						subject: "item",
						itemUid: U.forge,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
					order,
				]);
				const initial = {
					...fixture.initial,
					state: {
						...fixture.initial.state,
						items: fixture.initial.state.items.map((item) => {
							if (item.id === fixture.far.id)
								return {
									...item,
									location: {
										space: item.location.space,
										position: {
											x: 0,
											y: 1,
										},
									},
								};
							if (item.id === fixture.ticket.id)
								return {
									...item,
									location: {
										space: item.location.space,
										position: {
											x: 4,
											y: 2,
										},
									},
								};
							return item;
						}),
					},
				};
				const engine = yield* createEngineFixtureFx({
					config: fixture.prepared,
					initial: {
						kind: "restore",
						checkpoint: initial,
					},
				});
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: fixture.source.id,
							productionUid: 801,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const after = engine.readCheckpointFn();
				expect(after.state.items).toEqual(initial.state.items);
				expect(after.state.spaces).toEqual(initial.state.spaces);
				expect(after.state.jobs).toMatchObject([
					{
						ownerItemId: fixture.source.id,
						remainingMs: 0,
					},
				]);
				expect(reply.events).toEqual([]);
				expect(after.identityCursor).toBeGreaterThan(before.identityCursor);
			}),
		),
	);
});
