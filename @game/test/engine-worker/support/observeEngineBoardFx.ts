import { Effect } from "effect";
import { expect } from "vitest";
import { z } from "zod";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import { EngineReadReplySchema } from "~/engine-worker/schema/EngineReadReplySchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";

const consumed = z.strictObject({
	pending: z.boolean(),
});

/** One observed Board on a started World; publication receipts cross the raw native controls. */
export const observeEngineBoardFx = Effect.fn("observeEngineBoardFx")(function* (
	config: GameConfigSchema.Type,
) {
	const fixture = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(config),
		preferences: {
			cheats: true,
			simpleMode: true,
		},
	});
	expect(
		fixture.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const controlFn = (op: keyof typeof Skb2.Control, payload: unknown = {}) =>
		EngineReadReplySchema.parse(
			fixture.binding.decodeFn(
				fixture.engine.control(
					fixture.binding.encodeFn({
						op: Skb2.Control[op],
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
						op: Skb2.Query["publication.read"],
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
		...fixture,
		controlFn,
		readFn,
		consumeFn,
	};
});
