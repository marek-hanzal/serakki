import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { NativeDropItemResultSchema } from "~/engine-worker/schema/NativeDropItemResultSchema";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { exactDropCommandFn } from "~test/item-apply-receive/support/attemptInteractionFx";
import {
	ReplacementTestUids as U,
	certainFn,
	createConfigFn,
	pulseOutcome,
	removeOutcome,
} from "./replacementSchedule.test/fixture";

const setupFx = Effect.fn(function* (config: ReturnType<typeof createConfigFn>) {
	const engine = yield* createStartedEngineFixtureFx({
		config: prepareGameConfigFn(config),
	});
	const before = engine.readCheckpointFn();
	const source = before.state.items.find(({ itemUid }) => itemUid === U.mover);
	const target = before.state.items.find(({ itemUid }) => itemUid === U.old);
	if (source === undefined || target === undefined)
		throw new Error("Replacement participants are absent.");
	return {
		engine,
		source,
		target,
	};
});
const disappearedFn = (events: readonly unknown[]) =>
	events.filter((event) =>
		isMatching(
			{
				type: "item:disappeared",
			},
			event,
		),
	);

it.effect(
	"does not retroactively age a fresh Lifetime or implicitly remove its surviving owner",
	() =>
		Effect.gen(function* () {
			const { engine, target, source } = yield* setupFx(
				createConfigFn({
					interval: [
						{
							uid: U.phase,
							intervalMs: 100,
							...pulseOutcome,
						},
					],
				}),
			);
			const expectFn = (value: number) => {
				const { items } = engine.readCheckpointFn().state;
				expect(items).toHaveLength(1);
				expect(items[0]).toMatchObject({
					itemUid: U.new,
					schedule: {
						[U.phase]: {
							remainingMs: 100,
						},
					},
					counters: {
						[U.pulses]: {
							value,
						},
					},
				});
				return items[0]?.id;
			};
			expect(engine.startLineFn(source.id, U.move).outcome.kind).toBe("ok");
			expect(engine.advanceFn().outcome.kind).toBe("ok");
			const replacement = expectFn(0);
			expect(replacement).not.toBe(target.id);
			expect(engine.advanceFn(3).outcome.kind).toBe("ok");
			expect(expectFn(3)).toBe(replacement);
		}),
);

it.effect.each([
	false,
	true,
])(
	"a new Lifetime starts earning time at the next boundary, including same-definition replacement (%s)",
	(sameDefinition) =>
		Effect.gen(function* () {
			const { engine, target, source } = yield* setupFx(
				createConfigFn(
					{
						interval: [
							{
								uid: U.phase,
								intervalMs: 100,
								...removeOutcome,
							},
						],
					},
					sameDefinition,
				),
			);
			expect(engine.startLineFn(source.id, U.move).outcome.kind).toBe("ok");
			expect(engine.advanceFn().outcome.kind).toBe("ok");
			const first = engine.readCheckpointFn();
			expect(first.state.items).toHaveLength(1);
			expect(first.state.items[0]?.id).not.toBe(target.id);
			expect(first.state.items[0]?.schedule?.[U.phase].remainingMs).toBe(100);
			const next = engine.advanceFn();
			expect(next.outcome.kind).toBe("ok");
			expect(engine.readCheckpointFn().state.items).toEqual([]);
			expect(disappearedFn(next.events)).toHaveLength(1);
		}),
);

it.effect("ages a replacement normally when it already existed before the step", () =>
	Effect.gen(function* () {
		const { engine, source, target } = yield* setupFx(
			createConfigFn({
				interval: [
					{
						uid: U.phase,
						intervalMs: 100,
						...removeOutcome,
					},
				],
			}),
		);
		expect(
			NativeDropItemResultSchema.parse(
				engine.resultFn(
					engine.commandFn({
						op: "ui.interaction.execute",
						payload: exactDropCommandFn(source, target),
					}),
				),
			).kind,
		).toBe("interaction");
		expect(engine.readCheckpointFn().state.items[0]?.schedule?.[U.phase].remainingMs).toBe(100);
		const reply = engine.advanceFn();
		expect(reply.outcome.kind).toBe("ok");
		expect(engine.readCheckpointFn().state.items).toEqual([]);
		expect(disappearedFn(reply.events)).toHaveLength(1);
	}),
);

it.effect(
	"transport still ages the preserved schedule using its step-start physical rule context",
	() =>
		Effect.gen(function* () {
			const config = createConfigFn({});
			delete config.items[U.mover]!.interactions;
			config.items[U.mover]!.interval = [
				{
					uid: U.moverInterval,
					intervalMs: 200,
					...pulseOutcome,
				},
				{
					uid: U.moverPhase,
					intervalMs: 500,
					type: "sequence",
					outcome: [],
				},
			];
			config.items[U.old]!.interactions = [
				{
					uid: U.receive,
					on: "receive",
					selector: {
						type: "any",
					},
					dragged: certainFn([
						{
							type: "item",
							subject: "self",
							placement: "drop",
							destination: {
								type: "space",
								spaceUid: U.room7,
							},
						},
					]),
				},
			];
			const { engine, source } = yield* setupFx(config);
			expect(engine.startLineFn(source.id, U.move).outcome.kind).toBe("ok");
			expect(engine.advanceFn().outcome.kind).toBe("ok");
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
			expect(engine.advanceFn().outcome.kind).toBe("ok");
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
);
