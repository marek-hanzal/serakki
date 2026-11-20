// long-file: 1193 lines; one wire contract admits the Game Worker envelopes, their operations, and view settlement.
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { RuntimeInstancesInputSchema } from "~/engine-worker/schema/RuntimeInstancesInputSchema";
import { z } from "zod";
import { isMatching, P } from "ts-pattern";
import { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeSnapshotSchema } from "~/engine-worker/schema/RuntimeSnapshotSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { CheatStateSchema } from "~/game-runtime/schema/CheatStateSchema";
import { DropItemResultSchema } from "~/item-interaction/schema/DropItemResultSchema";
import { BoardLineStatusSchema } from "~/engine-worker/schema/BoardLineStatusSchema";
import { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import { RuntimeInstancesSchema } from "~/engine-worker/schema/RuntimeInstancesSchema";
import { GameViewPublicationFields, GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { GameWorkerErrorSchema } from "./GameWorkerErrorSchema";
import { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";

const counterSchema = NonNegativeIntegerSchema;
const emptySchema = z.object({}).strict();
const itemRefSchema = z
	.object({
		itemId: RuntimeIdSchema,
		revision: RevisionSchema,
	})
	.strict();
const strictSourceSchema = itemRefSchema.extend({
	location: BoardLocationSchema,
});
const boardItemSchema = z
	.object({
		itemId: RuntimeIdSchema,
		itemUid: IdSchema,
		location: BoardLocationSchema,
	})
	.strict();
const boardOriginSchema = z
	.object({
		kind: z.literal("board"),
		boardEpoch: counterSchema,
	})
	.strict();
const toolOriginSchema = z
	.object({
		kind: z.literal("tool"),
	})
	.strict();
const detailOriginSchema = z
	.object({
		kind: z.literal("detail"),
		watchId: counterSchema,
	})
	.strict();
const originSchema = z.discriminatedUnion("kind", [
	boardOriginSchema,
	detailOriginSchema,
	toolOriginSchema,
]);
const strictTargetSchema = z
	.object({
		kind: z.literal("slot"),
		location: BoardLocationSchema,
		occupant: itemRefSchema.nullable(),
	})
	.strict();
const targetSchema = z
	.object({
		kind: z.literal("slot"),
		location: BoardLocationSchema,
		occupant: z
			.object({
				itemId: RuntimeIdSchema,
				itemUid: IdSchema,
			})
			.strict()
			.nullable(),
	})
	.strict();
const interactionStartSchema = z
	.object({
		interactionId: counterSchema,
		origin: originSchema,
		source: boardItemSchema,
	})
	.strict();
const interactionExecutionSchema = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("active"),
			interactionId: counterSchema,
			target: targetSchema,
		})
		.strict(),
	z
		.object({
			kind: z.literal("semantic"),
			origin: originSchema,
			source: boardItemSchema,
			target: targetSchema,
		})
		.strict(),
	z
		.object({
			kind: z.literal("exact"),
			source: strictSourceSchema,
			target: strictTargetSchema,
		})
		.strict(),
]);
const detailSelectionSchema = z
	.object({
		kind: z.literal("instance"),
		itemId: RuntimeIdSchema,
	})
	.strict();
const viewSelectionSchema = z
	.object({
		viewRevision: counterSchema,
		boardObservationRevision: counterSchema.nullable(),
		detail: z
			.object({
				watchId: counterSchema,
				target: detailSelectionSchema,
			})
			.strict()
			.nullable(),
	})
	.strict()
	.refine(
		({ viewRevision, boardObservationRevision }) =>
			boardObservationRevision === null || boardObservationRevision <= viewRevision,
		{
			message: "Board observation must open no later than its containing view selection.",
		},
	);
const playbackSchema = z
	.object({
		revision: counterSchema,
		mode: z.enum([
			"automatic",
			"manual",
		]),
		paused: z.boolean(),
		running: z.boolean(),
		speedMultiplier: z.number().finite().positive(),
	})
	.strict();
const persistenceSchema = z
	.object({
		enabled: z.boolean(),
		dirty: z.boolean(),
		writePending: z.boolean(),
		durableThroughSequence: counterSchema.nullable(),
	})
	.strict();
const controlSchema = z
	.object({
		statusRevision: counterSchema,
		lifecycle: z.enum([
			"prepared",
			"active",
			"closing",
			"frozen",
			"closed",
		]),
		playback: playbackSchema,
		persistence: persistenceSchema,
	})
	.strict();
const sessionSchema = controlSchema.extend({
	worldTime: GameTimeSchema,
	currentSpace: RuntimeIdSchema,
	currentSpaceUid: IdSchema,
	currentPlaylistUid: IdSchema.nullable(),
	entrySeen: z.boolean(),
	cheats: CheatStateSchema.extend({
		enabled: z.boolean(),
	}),
});
const limitsSchema = z
	.object({
		maxViewHz: z.number().finite().positive(),
		maxPendingRequests: z.number().int().positive(),
	})
	.strict();
const openSchema = z
	.object({
		config: CompiledGameConfigSchema,
		initial: z.discriminatedUnion("kind", [
			z
				.object({
					kind: z.literal("new"),
				})
				.strict(),
			z
				.object({
					kind: z.literal("restore"),
					checkpoint: CheckpointSchema,
				})
				.strict(),
		]),
		preferences: z
			.object({
				simpleMode: z.boolean(),
				cheats: z.boolean(),
			})
			.strict(),
		simulation: z
			.object({
				mode: z.enum([
					"automatic",
					"manual",
				]),
				speedUpMultiplier: z.number().finite().positive(),
			})
			.strict(),
		diagnostics: z
			.union([
				z
					.object({
						packageId: OpaqueIdSchema,
						contentHash: z.string().min(1),
						gameVersion: z.string().min(1),
						serakkiVersion: z.string().min(1),
					})
					.strict(),
				z
					.object({
						projectId: OpaqueIdSchema,
						projectRevision: counterSchema,
					})
					.strict(),
			])
			.optional(),
		persistence: z.discriminatedUnion("kind", [
			z
				.object({
					kind: z.literal("none"),
				})
				.strict(),
			z
				.object({
					kind: z.literal("host"),
					autosaveIntervalMs: z.number().int().positive(),
				})
				.strict(),
		]),
	})
	.strict();
const toolOwnerFields = {
	origin: toolOriginSchema,
	ownerItemId: RuntimeIdSchema,
};
const playerOwnerFields = {
	origin: z.discriminatedUnion("kind", [
		boardOriginSchema,
		detailOriginSchema,
	]),
	ownerItemId: RuntimeIdSchema,
	ownerIdentity: boardItemSchema.omit({
		itemId: true,
	}),
};
const enabledSchema = z
	.object({
		enabled: z.boolean(),
	})
	.strict();
/**
 * Request vocabulary. `session.*` prepares, admits, settles or freezes one session;
 * `request.cancel` cancels before the protected commit boundary. `playback.set` carries
 * a revisioned desired pause/mode and `simulation.advance` a bounded manual step count
 * (tool work, never elapsed-time compensation). `view.set` selects the Board and at most
 * one Detail watch. `session.preferences` carries host assistance/cheat permission and
 * is never saved. `studio.showSpace` and `studio.relocateItem` are ephemeral (relocation
 * preserves ownership and paid work); `studio.resetSpace` resets one initialized Space
 * atomically. `board.read` and `studio.*` reads are explicit pinned tool reads, never a
 * UI subscription.
 */
const operationSchema = z.discriminatedUnion("op", [
	z
		.object({
			op: z.literal("session.open"),
			payload: openSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("session.activate"),
			payload: emptySchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("session.close"),
			payload: z
				.object({
					save: z.enum([
						"flush",
						"discard",
					]),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("session.fail"),
			payload: z
				.object({
					source: z.enum([
						"presentation",
						"host",
					]),
					message: z.string().max(8192),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("request.cancel"),
			payload: z
				.object({
					targetRequestId: counterSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("playback.set"),
			payload: z
				.object({
					playbackRevision: counterSchema,
					mode: z.enum([
						"automatic",
						"manual",
					]),
					paused: z.boolean(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("simulation.advance"),
			payload: z
				.object({
					steps: z.number().int().min(1).max(6000),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("view.set"),
			payload: viewSelectionSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("item.activate"),
			payload: z
				.object({
					origin: originSchema,
					item: boardItemSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.start"),
			payload: z.union([
				z.strictObject({
					...toolOwnerFields,
					productionUid: IdSchema,
				}),
				z.strictObject({
					...playerOwnerFields,
					productionUid: IdSchema,
				}),
			]),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.cancelJob"),
			payload: z.union([
				z.strictObject({
					...toolOwnerFields,
					jobId: RuntimeIdSchema,
				}),
				z.strictObject({
					...playerOwnerFields,
					jobId: RuntimeIdSchema,
				}),
			]),
		})
		.strict(),
	z
		.object({
			op: z.literal("session.preferences"),
			payload: openSchema.shape.preferences,
		})
		.strict(),
	z
		.object({
			op: z.literal("game.acknowledgeEntry"),
			payload: emptySchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("cheat.setSpeedUp"),
			payload: enabledSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("cheat.spawnItem"),
			payload: z
				.object({
					itemUid: IdSchema,
					origin: BoardLocationSchema.optional(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("cheat.removeItem"),
			payload: z.union([
				z
					.object({
						origin: boardOriginSchema,
						item: boardItemSchema,
					})
					.strict(),
				z
					.object({
						origin: toolOriginSchema,
						item: itemRefSchema,
					})
					.strict(),
			]),
		})
		.strict(),
	z
		.object({
			op: z.literal("cheat.setWorldTime"),
			payload: z
				.object({
					time: GameTimeSchema,
				})
				.strict(),
		})
		.strict(),
	z.strictObject({
		op: z.literal("studio.showSpace"),
		payload: z.strictObject({
			space: RuntimeIdSchema,
		}),
	}),
	z.strictObject({
		op: z.literal("studio.relocateItem"),
		payload: z.strictObject({
			itemId: RuntimeIdSchema,
			location: BoardLocationSchema,
		}),
	}),

	z
		.object({
			op: z.literal("studio.resetSpace"),
			payload: z
				.object({
					space: RuntimeIdSchema,
					spaceUid: IdSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("interaction.start"),
			payload: interactionStartSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("interaction.execute"),
			payload: interactionExecutionSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("interaction.cancel"),
			payload: z
				.object({
					interactionId: counterSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.boardText"),
			payload: z
				.object({
					space: RuntimeIdSchema.optional(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("board.read"),
			payload: z
				.object({
					space: RuntimeIdSchema.optional(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.instances"),
			payload: RuntimeInstancesInputSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.productionStatus"),
			payload: z
				.object({
					ownerItemId: RuntimeIdSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.inspectState"),
			payload: z
				.object({
					focus: z.discriminatedUnion("kind", [
						z
							.object({
								kind: z.literal("world"),
							})
							.strict(),
						z
							.object({
								kind: z.literal("item"),
								itemId: RuntimeIdSchema,
							})
							.strict(),
					]),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("save.flush"),
			payload: emptySchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("save.manual"),
			payload: emptySchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("save.validate"),
			payload: z
				.object({
					checkpoint: CheckpointSchema,
				})
				.strict(),
		})
		.strict(),
]);

const diagnosticCaptureSchema = z
	.object({
		checkpoint: CheckpointSchema,
		text: GameIncidentWriteSchema.shape.text,
		records: z.array(DiagnosticRecordSchema).max(128),
	})
	.strict();

const hostSaveReceiptSchema = z
	.object({
		writeId: OpaqueIdSchema,
		slot: z.enum([
			"current",
			"manual",
		]),
		savedAtUnixMs: z.number().finite(),
	})
	.strict();
const saveReceiptSchema = z
	.object({
		coveredSequence: counterSchema,
		status: z.enum([
			"written",
			"already-current",
		]),
		...hostSaveReceiptSchema.shape,
	})
	.strict();
const diagnosticSchema = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("world"),
			value: RuntimeSnapshotSchema.options[0],
		})
		.strict(),
	z
		.object({
			kind: z.literal("item"),
			value: RuntimeSnapshotSchema.options[1],
		})
		.strict(),
	z
		.object({
			kind: z.literal("not-found"),
		})
		.strict(),
]);
const boardReadSchema = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("ready"),
			board: GameViewSchema.shape.board.unwrap(),
		})
		.strict(),
	z
		.object({
			kind: z.enum([
				"not-found",
				"invalid-definition",
			]),
		})
		.strict(),
]);
const resultSchema = z.discriminatedUnion("op", [
	z
		.object({
			op: z.literal("session.open"),
			value: z
				.object({
					limits: limitsSchema,
					session: sessionSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("session.activate"),
			value: controlSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("session.close"),
			value: z
				.object({
					commitSequence: counterSchema,
					save: saveReceiptSchema.nullable(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("session.fail"),
			value: controlSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("request.cancel"),
			value: z.enum([
				"cancelled-before-commit",
				"too-late",
				"already-settled",
			]),
		})
		.strict(),
	z
		.object({
			op: z.literal("playback.set"),
			value: playbackSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("simulation.advance"),
			value: z
				.object({
					steps: counterSchema,
					simulatedMs: counterSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("view.set"),
			value: z
				.object({
					viewRevision: counterSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("item.activate"),
			value: z.enum([
				"open-detail",
				"accepted",
				"stale",
			]),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.start"),
			value: z
				.object({
					jobId: RuntimeIdSchema,
					ownerItemId: RuntimeIdSchema,
					productionUid: IdSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.cancelJob"),
			value: z
				.object({
					cancelled: z.boolean(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("session.preferences"),
			value: emptySchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("game.acknowledgeEntry"),
			value: z
				.object({
					changed: z.boolean(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("cheat.setSpeedUp"),
			value: CheatStateSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("cheat.spawnItem"),
			value: strictSourceSchema.extend({
				itemUid: IdSchema,
			}),
		})
		.strict(),
	z
		.object({
			op: z.literal("cheat.removeItem"),
			value: z
				.object({
					removed: z.boolean(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("cheat.setWorldTime"),
			value: z
				.object({
					time: GameTimeSchema,
				})
				.strict(),
		})
		.strict(),
	z.strictObject({
		op: z.literal("studio.showSpace"),
		value: z.strictObject({
			space: RuntimeIdSchema,
			spaceUid: IdSchema,
		}),
	}),
	z.strictObject({
		op: z.literal("studio.relocateItem"),
		value: z.strictObject({
			itemId: RuntimeIdSchema,
			itemUid: IdSchema,
			previousLocation: BoardLocationSchema,
			location: BoardLocationSchema,
		}),
	}),
	z
		.object({
			op: z.literal("studio.resetSpace"),
			value: z
				.object({
					space: RuntimeIdSchema,
					spaceUid: IdSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("interaction.start"),
			value: z
				.object({
					accepted: z.boolean(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("interaction.execute"),
			value: DropItemResultSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("interaction.cancel"),
			value: emptySchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.boardText"),
			value: z
				.object({
					readSequence: counterSchema,
					space: RuntimeIdSchema,
					text: z.string(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("board.read"),
			value: z
				.object({
					readSequence: counterSchema,
					value: boardReadSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.instances"),
			value: z
				.object({
					readSequence: counterSchema,
					value: RuntimeInstancesSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.productionStatus"),
			value: z
				.object({
					readSequence: counterSchema,
					value: BoardLineStatusSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.inspectState"),
			value: z
				.object({
					readSequence: counterSchema,
					value: diagnosticSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("save.flush"),
			value: saveReceiptSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("save.manual"),
			value: saveReceiptSchema,
		})
		.strict(),
	z
		.object({
			op: z.literal("save.validate"),
			value: emptySchema,
		})
		.strict(),
]);
const headerFields = {
	protocol: z.literal(1),
	sessionId: OpaqueIdSchema,
};
const boardPatchSchema = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("replace"),
			value: GameViewSchema.shape.board.unwrap(),
		})
		.strict(),
	z
		.object({
			kind: z.literal("patch"),
			boardEpoch: counterSchema,
			actors: z
				.object({
					upsert: GameViewSchema.shape.board.unwrap().shape.actors,
					remove: z.array(RuntimeIdSchema),
				})
				.strict()
				.optional(),
			environment: GameViewSchema.shape.board.unwrap().shape.environment.optional(),
			navigationNotice: GameViewSchema.shape.board.unwrap().shape.navigationNotice.optional(),
		})
		.strict(),
]);
const frameFields = {
	publicationId: counterSchema,
	viewRevision: counterSchema,
	throughSequence: counterSchema,
	simulationStep: counterSchema,
	presentation: z.enum([
		"continue",
		"reset",
	]),
	liveCurrentSpaceChanged: EnginePublicationSchema.shape.liveCurrentSpaceChanged,
	hints: GameViewSchema.shape.hints,
};
const frameSchema = z.discriminatedUnion("mode", [
	z
		.object({
			...frameFields,
			mode: z.literal("snapshot"),
			session: sessionSchema,
			board: GameViewSchema.shape.board,
			detail: GameViewSchema.shape.detail,
			interaction: GameViewSchema.shape.interaction,
		})
		.strict(),
	z
		.object({
			...frameFields,
			mode: z.literal("update"),
			basePublicationId: counterSchema,
			session: z.union([
				sessionSchema,
				GameTimeSchema,
			]),
			board: boardPatchSchema.nullable().optional(),
			detail: GameViewSchema.shape.detail.optional(),
			interaction: GameViewSchema.shape.interaction.optional(),
		})
		.strict(),
]);
const viewMessage = z.strictObject({
	...headerFields,
	kind: z.literal("view"),
	frame: frameSchema,
});
// The watch ID routes the private Worker's Detail to the renderer subscription.
const publishedDetail = z
	.custom<GameViewSchema.Detail>(
		isMatching({
			watchId: P.number.int().between(0, Number.MAX_SAFE_INTEGER),
		}),
	)
	.nullable();
// Only the private Worker port supplies these projections. Frame routing and credit still use the full contract.
export const GameWorkerPublishedViewSchema = viewMessage.extend({
	frame: z.discriminatedUnion("mode", [
		frameSchema.options[0].extend({
			...GameViewPublicationFields,
			board: z
				.custom<GameViewSchema.Board>(
					isMatching({
						actors: P.array(),
					}),
				)
				.nullable(),
			detail: publishedDetail,
		}),
		frameSchema.options[1].extend({
			hints: GameViewPublicationFields.hints,
			interaction: GameViewPublicationFields.interaction.optional(),
			board: z
				.custom<z.infer<typeof boardPatchSchema>>(
					isMatching({
						kind: P.union("replace", "patch"),
					}),
				)
				.nullable()
				.optional(),
			detail: publishedDetail.optional(),
		}),
	]),
});
const interactionTargetSchema = z
	.object({
		interactionId: counterSchema,
		targetRevision: counterSchema,
		target: targetSchema.nullable(),
	})
	.strict();
const hostSaveSchema = z
	.object({
		slot: z.enum([
			"current",
			"manual",
		]),
		capturedAtSequence: counterSchema,
		checkpoint: CheckpointSchema,
	})
	.strict();

/** Closed, value-only protocol shared by Web and Desktop; engine Effects never cross this boundary. */
export const GameWorkerProtocolSchema = z
	.discriminatedUnion("kind", [
		z
			.object({
				...headerFields,
				kind: z.literal("diagnostics"),
				capture: diagnosticCaptureSchema,
			})
			.strict(),
		z
			.object({
				...headerFields,
				kind: z.literal("request"),
				requestId: counterSchema,
				operation: operationSchema,
			})
			.strict(),
		z
			.object({
				...headerFields,
				kind: z.literal("reply"),
				requestId: counterSchema,
				settledThroughSequence: counterSchema,
				outcome: z.discriminatedUnion("kind", [
					z
						.object({
							kind: z.literal("ok"),
							result: resultSchema,
						})
						.strict(),
					z
						.object({
							kind: z.literal("error"),
							error: GameWorkerErrorSchema,
						})
						.strict(),
				]),
			})
			.strict(),
		viewMessage,
		z
			.object({
				...headerFields,
				kind: z.literal("status"),
				control: controlSchema,
				error: GameWorkerErrorSchema.optional(),
			})
			.strict(),
		z
			.object({
				...headerFields,
				kind: z.literal("view-ack"),
				publicationId: counterSchema,
			})
			.strict(),
		z
			.object({
				...headerFields,
				kind: z.literal("view-resync"),
				failedPublicationId: counterSchema,
			})
			.strict(),
		z
			.object({
				...headerFields,
				kind: z.literal("interaction-target"),
				payload: interactionTargetSchema,
			})
			.strict(),
		z
			.object({
				...headerFields,
				kind: z.literal("host-request"),
				hostRequestId: counterSchema,
				op: z.literal("save.write"),
				payload: hostSaveSchema,
			})
			.strict(),
		z
			.object({
				...headerFields,
				kind: z.literal("host-reply"),
				hostRequestId: counterSchema,
				outcome: z.discriminatedUnion("kind", [
					z
						.object({
							kind: z.literal("ok"),
							receipt: hostSaveReceiptSchema,
						})
						.strict(),
					z
						.object({
							kind: z.literal("error"),
							error: GameWorkerErrorSchema,
						})
						.strict(),
				]),
			})
			.strict(),
	])
	.meta({
		id: "GameWorkerProtocolSchema",
	});
export type GameWorkerProtocolSchema = typeof GameWorkerProtocolSchema;
export namespace GameWorkerProtocolSchema {
	export type Type = z.infer<GameWorkerProtocolSchema>;
	export type Operation = z.infer<typeof operationSchema>;
	export type Result = z.infer<typeof resultSchema>;
	export type Value<Op extends Operation["op"]> = Extract<
		Result,
		{
			op: Op;
		}
	>["value"];
	export type Open = z.infer<typeof openSchema>;
	export type Session = z.infer<typeof sessionSchema>;
	export type Control = z.infer<typeof controlSchema>;
	export type Limits = z.infer<typeof limitsSchema>;
	export type ViewSelection = z.infer<typeof viewSelectionSchema>;
	export type DetailSelection = z.infer<typeof detailSelectionSchema>;
	export type Origin = z.infer<typeof originSchema>;
	export type InteractionDestination = z.infer<typeof targetSchema>;
	export type BoardItem = z.infer<typeof boardItemSchema>;
	export type InteractionTarget = z.infer<typeof interactionTargetSchema>;
	export type Frame = z.infer<typeof frameSchema>;
	export type BoardPatch = z.infer<typeof boardPatchSchema>;

	export type SaveReceipt = z.infer<typeof saveReceiptSchema>;
	export type HostSave = z.infer<typeof hostSaveSchema>;
	export type HostSaveReceipt = z.infer<typeof hostSaveReceiptSchema>;
	export type DiagnosticCapture = z.infer<typeof diagnosticCaptureSchema>;
}
