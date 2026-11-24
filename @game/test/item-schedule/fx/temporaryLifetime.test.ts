import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import {
	TemporaryTestUids as U,
	createTemporaryLifetimeTestConfig,
} from "./temporaryLifetime.test/createTemporaryLifetimeTestConfig";

it.effect(
	"restarts empty periods, retains drag identity and restores the exact remaining duration",
	() =>
		Effect.gen(function* () {
			const config = prepareGameConfigFn(
				createTemporaryLifetimeTestConfig([
					[
						U.temporaryPlain,
						0,
					],
				]),
			);
			const engine = yield* createStartedEngineFixtureFx({
				config,
			});
			const original = engine.readCheckpointFn().state.items[0];
			if (original === undefined) throw new Error("Lifetime fixture lost its owner.");
			for (const remainingMs of [
				500,
				400,
				300,
				200,
				100,
				600,
			]) {
				const reply = engine.advanceFn();
				expect(reply.outcome.kind).toBe("ok");
				expect(reply.events).toEqual([]);
				expect(engine.readCheckpointFn().state.items[0]).toMatchObject({
					id: original.id,
					revision: original.revision,
					schedule: {
						[U.plainPhase]: {
							remainingMs,
						},
					},
				});
			}
			expect(engine.advanceFn(2).outcome.kind).toBe("ok");
			const checkpoint = engine.readCheckpointFn();
			const restored = yield* restoreEngineFixtureFx(config, checkpoint);
			expect(restored.readCheckpointFn()).toEqual(checkpoint);
			expect(
				restored.readCheckpointFn().state.items[0]?.schedule?.[U.plainPhase]?.remainingMs,
			).toBe(400);
			const drop = restored.commandFn({
				op: "ui.interaction.execute",
				payload: {
					kind: "exact",
					source: {
						itemId: original.id,
						revision: original.revision,
						location: original.location,
					},
					target: {
						kind: "slot",
						location: {
							space: original.location.space,
							position: {
								x: 1,
								y: 0,
							},
						},
						occupant: null,
					},
				},
			});
			expect(drop.outcome).toMatchObject({
				kind: "ok",
				result: {
					kind: Skb3.DropKind.move,
				},
			});
			expect(restored.readCheckpointFn().state.items[0]).toMatchObject({
				id: original.id,
				location: {
					position: {
						x: 1,
						y: 0,
					},
				},
				schedule: {
					[U.plainPhase]: {
						remainingMs: 400,
					},
				},
			});
		}),
);

it.effect("does not retroactively age a temporary item created during the current step", () =>
	Effect.gen(function* () {
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(
				createTemporaryLifetimeTestConfig([
					[
						U.producer,
						0,
					],
				]),
			),
		});
		const owner = engine.readCheckpointFn().state.items[0];
		if (owner === undefined) throw new Error("Lifetime birth fixture lost its producer.");
		expect(engine.startLineFn(owner.id, U.line).outcome.kind).toBe("ok");
		expect(engine.advanceFn(2).outcome.kind).toBe("ok");
		expect(
			engine
				.readCheckpointFn()
				.state.items.find(({ itemUid }) => itemUid === U.temporaryPlain)?.schedule,
		).toEqual({
			[U.plainPhase]: {
				remainingMs: 600,
			},
		});
	}),
);
