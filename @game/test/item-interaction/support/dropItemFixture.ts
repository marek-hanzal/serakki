// long-file: 258 lines; one native drop fixture owns session setup, finite commands, and observation of the same World.
import { Skb2 } from "~/engine-worker/constant/Skb2";
import assert from "node:assert/strict";
import { Effect } from "effect";
import { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { DropItemCommand } from "~test/item-interaction/type/DropItemCommand";
import { NativeDropItemResultSchema } from "~/engine-worker/schema/NativeDropItemResultSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import type { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { config } from "./dropItemTestConfig";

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

/** One real C++ owner; helpers issue only finite commands and explicit cold reads. */
export const createDropFixtureFx = Effect.fn("createDropFixtureFx")(function* (
	gameConfig: GameConfigSchema.Type = config,
	checkpoint?: CheckpointSchema.Type,
) {
	const fixture = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(gameConfig),
		...(checkpoint === undefined
			? {}
			: {
					initial: {
						kind: "restore" as const,
						checkpoint,
					},
				}),
	});
	if (checkpoint === undefined)
		assert.equal(
			fixture.commandFn({
				op: "game.start",
				payload: {},
			}).outcome.kind,
			"ok",
		);
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			z
				.strictObject({
					engine: z.enum([
						"engine",
						"engine-neon",
					]),
					worldIntegrity: z.literal(true),
				})
				.parse(fixture.binding.decodeFn(fixture.engine.inspectWorld()));
		}),
	);
	const resultFn = (reply: NativeCommandReplySchema.Type) => {
		assert.equal(reply.outcome.kind, "ok");
		if (reply.outcome.kind !== "ok") throw new Error("Synthetic finite command was refused.");
		return reply.outcome.result;
	};
	const viewFn = (previousBoard: EngineWorkerViewSchema.Type["board"] = null) =>
		z
			.object({
				view: EngineWorkerViewSchema,
			})
			.parse(
				fixture.binding.decodeFn(
					fixture.engine.query(
						fixture.binding.encodeFn({
							op: Skb2.Query["publication.read"],
							payload: {
								previousBoard: previousBoard && {
									boardEpoch: previousBoard.boardEpoch,
									space: previousBoard.space,
									actors: previousBoard.actors.map(
										({ id, itemUid, materialUid }) => [
											id,
											itemUid,
											materialUid,
										],
									),
								},
							},
						}),
					),
				),
			).view;
	let nextInteractionId = 1;
	return {
		...fixture,
		resultFn,
		spawnFn: (
			itemUid: number,
			x: number,
			y = 0,
			space = fixture.readCheckpointFn().state.currentSpace,
		) =>
			StateItemSchema.parse(
				resultFn(
					fixture.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid,
							origin: {
								space,
								position: {
									x,
									y,
								},
							},
						},
					}),
				),
			),
		dropFn: (command: DropItemCommand) => {
			const reply = fixture.commandFn({
				op: "interaction.drop",
				payload: command,
			});
			return {
				reply,
				result: NativeDropItemResultSchema.parse(resultFn(reply)),
			};
		},
		holdFn: (item: z.infer<typeof StateItemSchema>) =>
			z
				.strictObject({
					itemId: z.number(),
					holdId: z.number(),
				})
				.parse(
					resultFn(
						fixture.commandFn({
							op: "interaction.hold",
							payload: semanticReferenceFn(item),
						}),
					),
				),
		queryFn: (op: keyof typeof Skb2.Query, payload: unknown = {}) =>
			fixture.binding.decodeFn(
				fixture.engine.query(
					fixture.binding.encodeFn({
						op: Skb2.Query[op],
						payload,
					}),
				),
			),
		controlFn: (op: keyof typeof Skb2.Control, payload: unknown = {}) =>
			fixture.binding.decodeFn(
				fixture.engine.control(
					fixture.binding.encodeFn({
						op: Skb2.Control[op],
						payload,
					}),
				),
			),
		viewFn,
		observeBoardFn: () => {
			fixture.engine.control(
				fixture.binding.encodeFn({
					op: Skb2.Control["view.set"],
					payload: {
						viewRevision: 1,
						boardObservationRevision: 1,
						detail: null,
					},
				}),
			);
			const receipt = z
				.object({
					readSequence: z.number(),
					viewRevision: z.number(),
					resetRevision: z.number(),
					view: EngineWorkerViewSchema,
				})
				.parse(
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
			fixture.engine.control(
				fixture.binding.encodeFn({
					op: Skb2.Control["publication.consume"],
					payload: {
						throughSequence: receipt.readSequence,
						viewRevision: receipt.viewRevision,
						resetRevision: receipt.resetRevision,
						navigationSequence: null,
					},
				}),
			);
			return receipt.view.board;
		},
		/** Acquiring/releasing the lease are real commands; only the target query is read-only. */
		previewWithLeaseFn: (
			source: z.infer<typeof StateItemSchema>,
			target: DropItemCommand.SemanticTarget,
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
			fixture.engine.control(
				fixture.binding.encodeFn({
					op: Skb2.Control["interaction.target"],
					payload: {
						interactionId,
						targetRevision: 1,
						target,
					},
				}),
			);
			const interaction = viewFn().interaction;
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
