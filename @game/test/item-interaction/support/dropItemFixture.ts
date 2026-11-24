import { Skb3 } from "~/engine-worker/constant/Skb3";
import assert from "node:assert/strict";
import { Effect } from "effect";
import type { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { NativeDropItemResultSchema } from "~/engine-worker/schema/NativeDropItemResultSchema";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import type { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";

export const exactReferenceFn = (item: z.infer<typeof StateItemSchema>) => ({
	itemId: item.id,
	revision: item.revision,
	location: item.location,
});
export const semanticReferenceFn = (item: z.infer<typeof StateItemSchema>) => ({
	itemId: item.id,
	itemUid: item.itemUid,
	location: item.location,
});
/** Plain Source/Target roles on a 3x2 Board; `emptyLocation` stays free and `occupiedLocation` holds the second spawn. */
const dropConfig = createInteractionTestConfig({
	board: {
		width: 3,
		height: 2,
	},
});
export const emptyLocation = (space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x: 2,
		y: 1,
	},
});
export const occupiedLocation = (space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x: 1,
		y: 0,
	},
});
/** One real C++ owner; helpers issue only finite commands and explicit cold reads. */
export const createDropFixtureFx = Effect.fn("createDropFixtureFx")(function* (
	gameConfig: GameConfigSchema.Type = dropConfig,
	checkpoint?: CheckpointSchema.Type,
) {
	const config = prepareGameConfigFn(gameConfig);
	const fixture = yield* checkpoint === undefined
		? createStartedEngineFixtureFx({
				config,
			})
		: createEngineFixtureFx({
				config,
				initial: {
					kind: "restore",
					checkpoint,
				},
			});
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			assert.partialDeepStrictEqual(fixture.binding.decodeFn(fixture.engine.inspect()), {
				worldIntegrity: true,
			});
		}),
	);
	/** One `publication.read`; audio hints exist only relative to a previously observed Board. */
	const readFn = (previousBoard: EngineWorkerViewSchema.Type["board"] = null) =>
		EnginePublicationSchema.parse(
			fixture.binding.decodeFn(
				fixture.engine.query(
					fixture.binding.encodeFn({
						op: Skb3.Query["publication.read"],
						payload: {
							previousBoard: previousBoard && {
								boardEpoch: previousBoard.boardEpoch,
								space: previousBoard.space,
								actors: previousBoard.actors.map(({ id, itemUid, materialUid }) => [
									id,
									itemUid,
									materialUid,
								]),
							},
						},
					}),
				),
			),
		);
	const controlFn = (op: keyof typeof Skb3.Control, payload: unknown = {}) =>
		fixture.binding.decodeFn(
			fixture.engine.control(
				fixture.binding.encodeFn({
					op: Skb3.Control[op],
					payload,
				}),
			),
		);
	const { resultFn } = fixture;
	let nextInteractionId = 1;
	return {
		...fixture,
		/** One native `ui.interaction.execute`; the C++ encoder alone admits the raw wire payload. */
		dropFn: (payload: unknown) => {
			const reply = fixture.commandFn({
				op: "ui.interaction.execute",
				payload,
			});
			return {
				reply,
				result: NativeDropItemResultSchema.parse(resultFn(reply)),
			};
		},
		/** Starts a tool interaction, which holds `item` until the interaction ends. */
		holdFn: (item: z.infer<typeof StateItemSchema>) => {
			const interactionId = nextInteractionId++;
			assert.equal(
				resultFn(
					fixture.commandFn({
						op: "ui.interaction.start",
						payload: {
							interactionId,
							origin: {
								kind: "tool",
							},
							source: semanticReferenceFn(item),
						},
					}),
				),
				true,
			);
			return {
				interactionId,
			};
		},
		/** Ends the interaction; a retired interaction releases nothing. */
		releaseFn: (hold: { readonly interactionId: number }) =>
			resultFn(
				fixture.commandFn({
					op: "ui.interaction.cancel",
					payload: hold,
				}),
			),
		queryFn: (op: keyof typeof Skb3.Query, payload: unknown = {}) =>
			fixture.binding.decodeFn(
				fixture.engine.query(
					fixture.binding.encodeFn({
						op: Skb3.Query[op],
						payload,
					}),
				),
			),
		controlFn,
		viewFn: (previousBoard: EngineWorkerViewSchema.Type["board"] = null) =>
			readFn(previousBoard).view,
		/** Opens a Board observation and consumes it; the returned Board anchors the next read's hints. */
		observeBoardFn: () => {
			controlFn("view.set", {
				viewRevision: 1,
				boardObservationRevision: 1,
				detail: null,
			});
			const receipt = readFn();
			controlFn("publication.consume", {
				throughSequence: receipt.readSequence,
				viewRevision: receipt.viewRevision,
				resetRevision: receipt.resetRevision,
				navigationSequence: null,
			});
			return receipt.view.board;
		},
		/** Acquiring/releasing the lease are real commands; only the target query is read-only. */
		previewWithLeaseFn: (
			source: z.infer<typeof StateItemSchema>,
			target: GameWorkerProtocolSchema.InteractionDestination,
		) => {
			const interactionId = nextInteractionId++;
			assert.equal(
				resultFn(
					fixture.commandFn({
						op: "ui.interaction.start",
						payload: {
							interactionId,
							origin: {
								kind: "tool",
							},
							source: semanticReferenceFn(source),
						},
					}),
				),
				true,
			);
			const held = fixture.readCheckpointFn();
			controlFn("interaction.target", {
				interactionId,
				targetRevision: 1,
				target,
			});
			const interaction = readFn().view.interaction;
			assert.ok(interaction);
			assert.ok(interaction.state === "active");
			assert.ok(interaction.preview);
			assert.deepEqual(fixture.readCheckpointFn(), held);
			resultFn(
				fixture.commandFn({
					op: "ui.interaction.cancel",
					payload: {
						interactionId,
					},
				}),
			);
			return interaction.preview;
		},
	};
});
