import { z } from "zod";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	ReplacementTestUids as U,
	createConfigFn,
	pulseLine,
	removeLine,
} from "./replacementSchedule.test/fixture";
const setupFx = Effect.fn(function* (config: ReturnType<typeof createConfigFn>) {
	const home = config.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Replacement fixture has no home.");
	home.board = [
		{
			itemUid: U.mover,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.old,
			x: 1,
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
	const before = engine.readCheckpointFn();
	const source = before.state.items.find(({ itemUid }) => itemUid === U.mover);
	const target = before.state.items.find(({ itemUid }) => itemUid === U.old);
	if (source === undefined || target === undefined)
		throw new Error("Replacement participants are absent.");
	return {
		engine,
		before,
		source,
		target,
	};
});

it("does not retroactively age a fresh Lifetime or implicitly remove its surviving owner", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, target, source } = yield* setupFx(
					createConfigFn({
						interval: [
							{
								uid: U.phase,
								intervalMs: 100,
								...pulseLine.outcome,
							},
						],
					}),
				);
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: source.id,
							productionUid: U.move,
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
				const first = engine.readCheckpointFn();
				expect(first.state.items).toHaveLength(1);
				expect(first.state.items[0]).toMatchObject({
					itemUid: U.new,
					schedule: {
						[U.phase]: {
							remainingMs: 100,
						},
					},
					counters: {
						[U.pulses]: {
							value: 0,
						},
					},
				});
				expect(first.state.items[0]?.id).not.toBe(target.id);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					}).outcome.kind,
				).toBe("ok");
				const later = engine.readCheckpointFn();
				expect(later.state.items).toHaveLength(1);
				expect(later.state.items[0]).toMatchObject({
					id: first.state.items[0]?.id,
					schedule: {
						[U.phase]: {
							remainingMs: 100,
						},
					},
					counters: {
						[U.pulses]: {
							value: 3,
						},
					},
				});
			}),
		),
	);
});
it.each([
	false,
	true,
])(
	"a new Lifetime starts earning time at the next boundary, including same-definition replacement (%s)",
	async (sameDefinition) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { engine, target, source } = yield* setupFx(
						createConfigFn(
							{
								interval: [
									{
										uid: U.phase,
										intervalMs: 100,
										...removeLine.outcome,
									},
								],
							},
							sameDefinition,
						),
					);
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: source.id,
								productionUid: U.move,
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
					const first = engine.readCheckpointFn();
					expect(first.state.items).toHaveLength(1);
					expect(first.state.items[0]?.id).not.toBe(target.id);
					expect(first.state.items[0]?.schedule?.[U.phase].remainingMs).toBe(100);
					const next = engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					expect(next.outcome.kind).toBe("ok");
					expect(engine.readCheckpointFn().state.items).toEqual([]);
					expect(
						eventTagsFn(next.events).filter(({ type }) => type === "item:disappeared"),
					).toHaveLength(1);
				}),
			),
		);
	},
);
it("does not admit an Interval pulse retroactively in its replacement step", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, source } = yield* setupFx(
					createConfigFn({
						interval: [
							{
								uid: U.interval,
								intervalMs: 100,
								...pulseLine.outcome,
							},
						],
					}),
				);
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: source.id,
							productionUid: U.move,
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
				expect(engine.readCheckpointFn().state.items[0]).toMatchObject({
					schedule: {
						[U.interval]: {
							remainingMs: 100,
						},
					},
					counters: {
						[U.pulses]: {
							value: 0,
						},
					},
				});
				expect(engine.readCheckpointFn().state.jobs).toEqual([]);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.items[0]?.counters?.[U.pulses]?.value).toBe(
					1,
				);
				expect(engine.readCheckpointFn().state.jobs).toEqual([]);
			}),
		),
	);
});
it("ages a replacement normally when it already existed before the step", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, source, target } = yield* setupFx(
					createConfigFn({
						interval: [
							{
								uid: U.phase,
								intervalMs: 100,
								...removeLine.outcome,
							},
						],
					}),
				);
				expect(
					engine.commandFn({
						op: "internal.applyReceive",
						payload: {
							sourceItemId: source.id,
							sourceRevision: source.revision,
							targetItemId: target.id,
							targetRevision: target.revision,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.readCheckpointFn().state.items[0]?.schedule?.[U.phase].remainingMs,
				).toBe(100);
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				expect(engine.readCheckpointFn().state.items).toEqual([]);
				expect(
					eventTagsFn(reply.events).filter(({ type }) => type === "item:disappeared"),
				).toHaveLength(1);
			}),
		),
	);
});
it("transport still ages the preserved schedule using its step-start physical rule context", async () => {
	const config = createConfigFn({});
	delete config.items[U.mover]!.interactions;
	config.items[U.mover]!.interval = [
		...(config.items[U.mover]!.interval ?? []).filter((timer) => timer.uid !== U.moverPhase),
		{
			uid: U.moverPhase,
			intervalMs: 500,
			type: "sequence",
			outcome: [],
		},
	];
	config.items[U.mover]!.interval = [
		{
			uid: U.moverInterval,
			intervalMs: 200,
			...pulseLine.outcome,
		},
		...config.items[U.mover]!.interval!,
	];
	config.items[U.old]!.interactions = [
		{
			uid: U.receive,
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: U.room7,
										},
									},
								],
							},
						],
					},
				],
			},
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, source } = yield* setupFx(config);
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: source.id,
							productionUid: U.move,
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
				const first = engine.readCheckpointFn();
				const room = first.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room7,
				);
				if (room === undefined) throw new Error("Transport did not initialize its target.");
				expect(first.state.items.find(({ id }) => id === source.id)).toMatchObject({
					location: {
						space: room.id,
					},
					schedule: {
						[U.moverPhase]: {
							remainingMs: 400,
						},
						[U.moverInterval]: {
							remainingMs: 100,
						},
					},
				});
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.readCheckpointFn().state.items.find(({ id }) => id === source.id),
				).toMatchObject({
					schedule: {
						[U.moverPhase]: {
							remainingMs: 300,
						},
						[U.moverInterval]: {
							remainingMs: 200,
						},
					},
					counters: {
						[U.pulses]: {
							value: 1,
						},
					},
				});
			}),
		),
	);
});

function eventTagsFn(events: readonly unknown[]) {
	return z
		.array(
			z
				.object({
					type: z.string(),
				})
				.catchall(z.unknown()),
		)
		.parse(events);
}
