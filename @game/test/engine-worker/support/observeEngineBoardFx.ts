import { Effect } from "effect";
import { expect } from "vitest";
import { z } from "zod";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import { EngineReadReplySchema } from "~/engine-worker/schema/EngineReadReplySchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";

const consumed = z.strictObject({
	pending: z.boolean(),
});

/** Observes the Board of an existing World; publication receipts cross the raw native controls. */
export const observeFixtureBoardFn = (
	fixture: Pick<
		Effect.Effect.Success<ReturnType<typeof createEngineFixtureFx>>,
		"binding" | "engine"
	>,
) => {
	const controlFn = (op: keyof typeof Skb3.Control, payload: unknown = {}) =>
		EngineReadReplySchema.parse(
			fixture.binding.decodeFn(
				fixture.engine.control(
					fixture.binding.encodeFn({
						op: Skb3.Control[op],
						payload,
					}),
				),
			),
		).value;
	controlFn("view.set", {
		viewRevision: 1,
		boardObservationRevision: 1,
		detail: null,
	});
	const readFn = () =>
		EnginePublicationSchema.parse(
			fixture.binding.decodeFn(
				fixture.engine.query(
					fixture.binding.encodeFn({
						op: Skb3.Query["publication.read"],
						payload: {
							previousBoard: null,
						},
					}),
				),
			),
		);
	const consumeFn = (frame: z.infer<typeof EnginePublicationSchema>) =>
		consumed.parse(
			controlFn("publication.consume", {
				throughSequence: frame.readSequence,
				viewRevision: frame.viewRevision,
				resetRevision: frame.resetRevision,
				navigationSequence: frame.liveCurrentSpaceChanged?.sequence ?? null,
			}),
		);
	return {
		controlFn,
		readFn,
		consumeFn,
	};
};

/** One observed Board on a started World. */
export const observeEngineBoardFx = Effect.fn("observeEngineBoardFx")(function* (
	config: GameConfigSchema.Type,
) {
	const fixture = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(config),
		preferences: {
			simpleMode: true,
		},
	});
	expect(
		fixture.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	return {
		...fixture,
		...observeFixtureBoardFn(fixture),
	};
});
