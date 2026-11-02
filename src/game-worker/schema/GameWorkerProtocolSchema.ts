import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { RuntimeSnapshotSchema } from "~/studio-board/schema/RuntimeSnapshotSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { CheatStateSchema } from "~/game-runtime/schema/CheatStateSchema";
import { DropItemResultSchema } from "~/item-interaction/schema/DropItemResultSchema";
import { BoardLineStatusSchema } from "~/studio-board/schema/BoardLineStatusSchema";
import { RuntimeInstancesSchema } from "~/studio-board/schema/RuntimeInstancesSchema";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { GameWorkerErrorSchema } from "./GameWorkerErrorSchema";
import { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";

const counterSchema = NonNegativeIntegerSchema;
const emptySchema = z.object({}).strict();
const itemRefSchema = z
	.object({
		itemId: IdSchema,
		revision: RevisionSchema,
	})
	.strict();
const strictSourceSchema = itemRefSchema.extend({
	location: BoardLocationSchema,
});
const boardItemSchema = z
	.object({
		itemId: IdSchema,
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
const originSchema = z.discriminatedUnion("kind", [
	boardOriginSchema,
	z
		.object({
			kind: z.literal("detail"),
			watchId: counterSchema,
		})
		.strict(),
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
				itemId: IdSchema,
				itemUid: IdSchema,
			})
			.strict()
			.nullable(),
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
const detailSelectionSchema = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("instance"),
			itemId: IdSchema,
		})
		.strict(),
	z
		.object({
			kind: z.literal("definition"),
			itemUid: IdSchema,
		})
		.strict(),
]);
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
	currentSpace: IdSchema,
	currentSpaceUid: IdSchema,
	currentPlaylistUid: IdSchema.nullable(),
	simpleMode: z.boolean(),
	entrySeen: z.boolean(),
	cheats: CheatStateSchema,
});
const limitsSchema = z
	.object({
		maxViewHz: z.number().finite().positive(),
		maxPendingRequests: z.number().int().positive(),
		maxPresentationHints: z.number().int().positive(),
	})
	.strict();
const openSchema = z
	.object({
		contentKey: IdSchema,
		config: GameConfigSchema,
		initial: z.discriminatedUnion("kind", [
			z
				.object({
					kind: z.literal("new"),
					simpleMode: z.boolean(),
				})
				.strict(),
			z
				.object({
					kind: z.literal("restore"),
					state: StateSchema,
				})
				.strict(),
		]),
		simulation: z
			.object({
				mode: z.enum([
					"automatic",
					"manual",
				]),
				speedUpMultiplier: z.number().finite().positive(),
				enableCheats: z.boolean(),
			})
			.strict(),
		diagnostics: z
			.union([
				z
					.object({
						packageId: IdSchema,
						contentHash: z.string().min(1),
						gameVersion: z.string().min(1),
						serakkiVersion: z.string().min(1),
					})
					.strict(),
				z
					.object({
						projectId: IdSchema,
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
const ownerFields = {
	origin: originSchema,
	ownerItemId: IdSchema,
};
const lineFields = {
	...ownerFields,
	executionUid: IdSchema,
};
const inputFields = {
	...lineFields,
	inputIndex: counterSchema,
};
const enabledSchema = z
	.object({
		enabled: z.boolean(),
	})
	.strict();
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
					code: z.string().max(256),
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
					intent: z.enum([
						"primary",
						"fill-queue",
					]),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.enqueue"),
			payload: z
				.object({
					...ownerFields,
					selection: z.discriminatedUnion("kind", [
						z
							.object({
								kind: z.literal("execution"),
								executionUid: IdSchema,
							})
							.strict(),
						z
							.object({
								kind: z.literal("default"),
							})
							.strict(),
					]),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.setDefault"),
			payload: z
				.object({
					...lineFields,
					selected: z.boolean(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.cancelJob"),
			payload: z
				.object({
					...ownerFields,
					jobId: IdSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.clearQueue"),
			payload: z
				.object({
					...ownerFields,
					executionUid: IdSchema.optional(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.removeQueuedRequest"),
			payload: z
				.object({
					...ownerFields,
					queueRequestId: IdSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("input.autofill"),
			payload: z.object(inputFields).strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("input.withdraw"),
			payload: z
				.object({
					...inputFields,
					amount: z.enum([
						"one",
						"all",
					]),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("game.setSimpleMode"),
			payload: enabledSchema,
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
			op: z.literal("cheat.setEnabled"),
			payload: enabledSchema,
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
					exactLocation: BoardLocationSchema.optional(),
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
	z
		.object({
			op: z.literal("studio.resetSpace"),
			payload: z
				.object({
					space: IdSchema,
					spaceUid: IdSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("interaction.start"),
			payload: z
				.object({
					interactionId: counterSchema,
					origin: originSchema,
					source: boardItemSchema,
				})
				.strict(),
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
					space: IdSchema.optional(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("board.read"),
			payload: z
				.object({
					space: IdSchema.optional(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.instances"),
			payload: z
				.object({
					itemIds: z.array(IdSchema).min(1).max(200).optional(),
					itemUid: IdSchema.optional(),
					space: IdSchema.optional(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("studio.productionStatus"),
			payload: z
				.object({
					ownerItemId: IdSchema,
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
								itemId: IdSchema,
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
					state: StateSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("diagnostics.capture"),
			payload: emptySchema,
		})
		.strict(),
]);

const diagnosticCaptureSchema = z
	.object({
		state: StateSchema,
		text: GameIncidentWriteSchema.shape.text,
		records: z.array(DiagnosticRecordSchema).max(128),
	})
	.strict();

const saveReceiptSchema = z
	.object({
		coveredSequence: counterSchema,
		status: z.enum([
			"written",
			"already-current",
		]),
		writeId: IdSchema,
		slot: z.enum([
			"current",
			"manual",
		]),
		savedAtUnixMs: z.number().finite(),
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
			claims: z.array(
				z
					.object({
						itemId: IdSchema,
						location: BoardLocationSchema,
						kind: z.enum([
							"board",
							"delivery-origin",
						]),
					})
					.strict(),
			),
		})
		.strict(),
	z
		.object({
			kind: z.enum([
				"not-initialized",
				"not-found",
				"invalid-definition",
			]),
		})
		.strict(),
]);
const productionStatusSchema = BoardLineStatusSchema.omit({
	requests: true,
}).extend({
	requests: z.array(
		z
			.object({
				queueRequestId: IdSchema,
				executionUid: IdSchema,
				lineTitle: z.string().nullable(),
			})
			.strict(),
	),
});
const resultSchema = z.discriminatedUnion("op", [
	z
		.object({
			op: z.literal("session.open"),
			value: z
				.object({
					contentKey: IdSchema,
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
			op: z.literal("production.enqueue"),
			value: z
				.object({
					queueRequestId: IdSchema,
					ownerItemId: IdSchema,
					executionUid: IdSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.setDefault"),
			value: z
				.object({
					selectedExecutionUid: IdSchema.nullable(),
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
			op: z.literal("production.clearQueue"),
			value: z
				.object({
					removedQueueRequestIds: z.array(IdSchema),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("production.removeQueuedRequest"),
			value: z
				.object({
					removed: z.boolean(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("input.autofill"),
			value: z
				.object({
					scheduledItemCount: counterSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("input.withdraw"),
			value: z
				.object({
					withdrawnItemCount: counterSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			op: z.literal("game.setSimpleMode"),
			value: enabledSchema,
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
			op: z.literal("cheat.setEnabled"),
			value: CheatStateSchema,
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
	z
		.object({
			op: z.literal("studio.resetSpace"),
			value: z
				.object({
					space: IdSchema,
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
					space: IdSchema,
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
					value: productionStatusSchema,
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
	z
		.object({
			op: z.literal("diagnostics.capture"),
			value: diagnosticCaptureSchema.nullable(),
		})
		.strict(),
]);
const headerFields = {
	protocol: z.literal(1),
	sessionId: IdSchema,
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
					remove: z.array(IdSchema),
				})
				.strict()
				.optional(),
			deliveries: GameViewSchema.shape.board.unwrap().shape.deliveries.optional(),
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
	session: sessionSchema,
	presentation: z.enum([
		"continue",
		"reset",
	]),
	liveCurrentSpaceChanged: z
		.object({
			sequence: counterSchema,
		})
		.strict()
		.nullable(),
	hints: GameViewSchema.shape.hints,
};
const frameSchema = z.discriminatedUnion("mode", [
	z
		.object({
			...frameFields,
			mode: z.literal("snapshot"),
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
			board: boardPatchSchema.nullable().optional(),
			detail: GameViewSchema.shape.detail.optional(),
			interaction: GameViewSchema.shape.interaction.optional(),
		})
		.strict(),
]);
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
		state: StateSchema,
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
		z
			.object({
				...headerFields,
				kind: z.literal("view"),
				frame: frameSchema,
			})
			.strict(),
		z
			.object({
				...headerFields,
				kind: z.literal("status"),
				commitSequence: counterSchema,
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
							receipt: z
								.object({
									writeId: IdSchema,
									slot: z.enum([
										"current",
										"manual",
									]),
									savedAtUnixMs: z.number().finite(),
								})
								.strict(),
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
	export type Playback = z.infer<typeof playbackSchema>;
	export type Limits = z.infer<typeof limitsSchema>;
	export type ViewSelection = z.infer<typeof viewSelectionSchema>;
	export type DetailSelection = z.infer<typeof detailSelectionSchema>;
	export type Origin = z.infer<typeof originSchema>;
	export type InteractionDestination = z.infer<typeof targetSchema>;
	export type BoardItem = z.infer<typeof boardItemSchema>;
	export type InteractionTarget = z.infer<typeof interactionTargetSchema>;
	export type InteractionExecution = z.infer<typeof interactionExecutionSchema>;
	export type Frame = z.infer<typeof frameSchema>;
	export type BoardPatch = z.infer<typeof boardPatchSchema>;
	export type SaveReceipt = z.infer<typeof saveReceiptSchema>;
	export type HostSave = z.infer<typeof hostSaveSchema>;
	export type Diagnostic = z.infer<typeof diagnosticSchema>;
	export type DiagnosticCapture = z.infer<typeof diagnosticCaptureSchema>;
}
