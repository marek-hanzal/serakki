// long-file: 624 lines; one adapter: the Game Worker's protocol state over either engine (Board observation, Detail watch, interaction lease, publication witness) and the intent dispatch that stamps it share one lifetime.
import { Effect } from "effect";
import { z } from "zod";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { readPreviousBoardWitnessFn } from "~/engine-worker/fn/readPreviousBoardWitnessFn";
import { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import { EngineReadReplySchema } from "~/engine-worker/schema/EngineReadReplySchema";
import { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { ParityEncodeError } from "~parity/error/ParityEncodeError";
import type { ParityBinding } from "~parity/type/ParityBinding";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import { readGameWorkerOriginErrorFn } from "~/game-worker/fn/readGameWorkerOriginErrorFn";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type {
	ParityEngine,
	ParityEngineFactory,
	ParityOutcome,
	ParityWorld,
} from "~parity/type/ParityEngine";
import type { ParityIntent, ParityItem, ParityTarget } from "~parity/type/ParityIntent";

const hostErrorSchema = z.object({
	code: z.number(),
	nativeError: z.instanceof(Uint8Array).optional(),
});
// Read as data: the product schema also enforces a started world, and parity must
// observe worlds whose start was refused.
const contextSchema = z.object({
	boardEpoch: z.number(),
	hasBoardFacts: z.boolean(),
	session: z.object({
		currentSpace: z.number(),
	}),
	detail: z.object({
		watchId: z.number().nullable(),
		ownerItemId: z.number().nullable(),
	}),
	population: z.unknown(),
});
// Command settlements as data: refusal shapes are protocol, compared canonically.
const commandReplySchema = z.object({
	events: z.array(z.unknown()),
	outcome: z.discriminatedUnion("kind", [
		z.object({
			kind: z.literal("ok"),
			result: z.unknown(),
		}),
		z.object({
			kind: z.literal("error"),
			error: z.unknown(),
		}),
	]),
});
// Board reads carry positional actor rows; the product binds them as for publications.
const boardReadSchema = z.union([
	z.strictObject({
		kind: z.literal("ready"),
		board: EngineWorkerViewSchema.shape.board.unwrap(),
	}),
	z.strictObject({
		kind: z.literal("not-found"),
	}),
]);
type Origin = "board" | "detail" | "tool";

const openFn = (binding: ParityBinding, world: ParityWorld) => {
	const readHostErrorFn = (cause: unknown): unknown => {
		const parsed = hostErrorSchema.safeParse(cause);
		if (!parsed.success) throw cause;
		return parsed.data.nativeError === undefined
			? {
					code: parsed.data.code,
				}
			: binding.decodeFn(parsed.data.nativeError);
	};
	// A world the candidate's codec cannot express is refused as a malformed message.
	const readConstructionErrorFn = (cause: unknown): unknown => {
		if (cause instanceof ParityEncodeError)
			return {
				code: EngineErrorCode.InvalidMessage,
			};
		return readHostErrorFn(cause);
	};
	let preferences = world.preferences;
	const constructFn = (initial: unknown) =>
		binding.createFn(
			binding.encodeFn({
				config: world.config,
				preferences,
				initial,
			}),
		);
	let engine: GameEngine;
	try {
		engine = constructFn(world.initial);
	} catch (cause) {
		return {
			kind: "refused" as const,
			error: readConstructionErrorFn(cause),
		};
	}
	// Protocol state of one mounted Game view; a restored engine starts it anew.
	let viewRevision = 0,
		watchId = 0,
		detailItemId: number | null = null,
		interactionId = 0,
		activeInteraction: number | null = null,
		targetRevision = 0,
		lastBoard: z.infer<typeof EnginePublicationSchema>["view"]["board"] = null;
	const observation = 1;

	const commandFn = (op: keyof typeof Skb2.Command, payload: unknown): ParityOutcome => {
		const reply = commandReplySchema.parse(
			binding.decodeFn(
				engine.command(
					binding.encodeFn({
						op: Skb2.Command[op],
						payload,
					}),
				),
			),
		);
		return reply.outcome.kind === "ok"
			? {
					kind: "accepted",
					value: reply.outcome.result,
					facts: reply.events,
				}
			: {
					kind: "refused",
					error: reply.outcome.error,
				};
	};
	const readFn = (channel: "query" | "control", op: number, payload: unknown): ParityOutcome => {
		try {
			const bytes = binding.encodeFn({
				op,
				payload,
			});
			const raw = binding.decodeFn(
				channel === "query" ? engine.query(bytes) : engine.control(bytes),
			);
			return {
				kind: "accepted",
				value: op === Skb2.Query["checkpoint.save"] ? raw : EngineReadReplySchema.parse(raw).value,
				facts: [],
			};
		} catch (cause) {
			return {
				kind: "failed",
				error: readHostErrorFn(cause),
			};
		}
	};
	const contextFn = () =>
		contextSchema.parse(
			binding.decodeFn(
				engine.query(
					binding.encodeFn({
						op: Skb2.Query["publication.context"],
						payload: {},
					}),
				),
			),
		);
	const selectViewFn = () =>
		readFn("control", Skb2.Control["view.set"], {
			viewRevision: ++viewRevision,
			boardObservationRevision: observation,
			detail:
				detailItemId === null
					? null
					: {
							watchId,
							target: {
								kind: "instance",
								itemId: detailItemId,
							},
						},
		});
	const publicationFn = () =>
		EnginePublicationSchema.parse(
			binding.decodeFn(
				engine.query(
					binding.encodeFn({
						op: Skb2.Query["publication.read"],
						payload: {
							previousBoard: readPreviousBoardWitnessFn(contextFn(), lastBoard),
						},
					}),
				),
			),
		);
	const boardOriginFn = () => ({
		kind: "board" as const,
		boardEpoch: contextFn().boardEpoch,
	});
	const originFn = (origin: Origin) => {
		if (origin === "tool")
			return {
				kind: "tool" as const,
			};
		return origin === "board"
			? boardOriginFn()
			: {
					kind: "detail" as const,
					watchId: contextFn().detail.watchId ?? 0,
				};
	};
	// The server refuses an intent of a retired view before the engine sees it.
	const admitFn = (
		operation: GameWorkerProtocolSchema.Operation,
		executeFn: () => ParityOutcome,
	): ParityOutcome => {
		const context = contextFn();
		const error = readGameWorkerOriginErrorFn({
			operation,
			context: {
				boardEpoch: context.boardEpoch,
				currentSpace: context.session.currentSpace,
				detailWatchId: context.detail.watchId,
				detailOwnerItemId: context.detail.ownerItemId,
			},
		});
		return error === null
			? executeFn()
			: {
					kind: "refused",
					error,
				};
	};
	const boardItemFn = ({ itemId, itemUid, location }: ParityItem) => ({
		itemId,
		itemUid,
		location,
	});
	const targetFn = ({ location, occupant }: ParityTarget) => ({
		kind: "slot" as const,
		location,
		occupant,
	});

	const productionFn = (
		intent: Extract<
			ParityIntent,
			{
				op: "production.start" | "production.cancelJob";
			}
		>,
	): ParityOutcome => {
		const origin = originFn(intent.origin);
		const detail =
			intent.op === "production.start"
				? {
						productionUid: intent.productionUid,
					}
				: {
						jobId: intent.jobId,
					};
		if (origin.kind === "tool")
			return commandFn(intent.op, {
				origin,
				ownerItemId: intent.owner.itemId,
				...detail,
			});
		const payload = {
			origin,
			ownerItemId: intent.owner.itemId,
			ownerIdentity: {
				itemUid: intent.owner.itemUid,
				location: intent.owner.location,
			},
		};
		const operation: GameWorkerProtocolSchema.Operation =
			intent.op === "production.start"
				? {
						op: intent.op,
						payload: {
							...payload,
							productionUid: intent.productionUid,
						},
					}
				: {
						op: intent.op,
						payload: {
							...payload,
							jobId: intent.jobId,
						},
					};
		return admitFn(operation, () =>
			commandFn(
				intent.op === "production.start" ? "ui.production.start" : "ui.production.cancelJob",
				operation.payload,
			),
		);
	};

	const applyFn = (intent: ParityIntent): ParityOutcome => {
		switch (intent.op) {
			case "game.start":
			case "game.acknowledgeEntry":
				return commandFn(intent.op, {});
			case "session.preferences": {
				const outcome = commandFn(intent.op, {
					simpleMode: intent.simpleMode,
					cheats: intent.cheats,
				});
				if (outcome.kind === "accepted")
					preferences = {
						simpleMode: intent.simpleMode,
						cheats: intent.cheats,
					};
				return outcome;
			}
			case "simulation.advance":
				return commandFn(intent.op, {
					steps: intent.steps,
				});
			case "cheat.setSpeedUp":
				return commandFn(intent.op, {
					enabled: intent.enabled,
				});
			case "cheat.setWorldTime":
				return commandFn(intent.op, {
					time: intent.time,
				});
			case "cheat.spawnItem":
				return commandFn(
					intent.op,
					intent.origin === undefined
						? {
								itemUid: intent.itemUid,
							}
						: {
								itemUid: intent.itemUid,
								origin: intent.origin,
							},
				);
			case "cheat.removeItem": {
				if (intent.origin === "tool")
					return commandFn("ui.cheat.removeItem", {
						origin: originFn("tool"),
						item: intent.item,
					});
				const payload = {
					origin: boardOriginFn(),
					item: boardItemFn(intent.item),
				};
				return admitFn(
					{
						op: intent.op,
						payload,
					},
					() => commandFn("ui.cheat.removeItem", payload),
				);
			}
			case "studio.showSpace":
				return commandFn(intent.op, {
					space: intent.space,
				});
			case "studio.relocateItem":
				return commandFn(intent.op, {
					itemId: intent.itemId,
					location: intent.location,
				});
			case "studio.resetSpace":
				return commandFn(intent.op, {
					space: intent.space,
					spaceUid: intent.spaceUid,
				});
			case "production.start":
			case "production.cancelJob":
				return productionFn(intent);
			case "item.activate": {
				const payload = {
					origin: originFn(intent.origin),
					item: boardItemFn(intent.item),
				};
				return admitFn(
					{
						op: intent.op,
						payload,
					},
					() => commandFn("ui.item.activate", payload),
				);
			}
			case "interaction.start": {
				const payload = {
					interactionId: ++interactionId,
					origin: originFn(intent.origin),
					source: boardItemFn(intent.source),
				};
				return admitFn(
					{
						op: intent.op,
						payload,
					},
					() => {
						const outcome = commandFn("ui.interaction.start", payload);
						if (outcome.kind === "accepted" && outcome.value === true)
							activeInteraction = payload.interactionId;
						return outcome;
					},
				);
			}
			case "interaction.target":
				return readFn("control", Skb2.Control["interaction.target"], {
					interactionId: activeInteraction ?? interactionId,
					targetRevision: ++targetRevision,
					target: targetFn(intent.target),
				});
			case "interaction.execute": {
				const outcome = commandFn("ui.interaction.execute", {
					kind: "active",
					interactionId: activeInteraction ?? interactionId,
					target: targetFn(intent.target),
				});
				activeInteraction = null;
				return outcome;
			}
			case "interaction.drop": {
				const payload = {
					kind: "semantic" as const,
					origin: originFn(intent.origin),
					source: boardItemFn(intent.source),
					target: targetFn(intent.target),
				};
				return admitFn(
					{
						op: "interaction.execute",
						payload,
					},
					() => commandFn("ui.interaction.execute", payload),
				);
			}
			case "interaction.exact":
				return commandFn("ui.interaction.execute", {
					kind: "exact",
					source: intent.source,
					target: {
						kind: "slot",
						location: intent.target.location,
						occupant: intent.target.occupant,
					},
				});
			case "interaction.cancel": {
				const outcome = commandFn("ui.interaction.cancel", {
					interactionId: activeInteraction ?? interactionId,
				});
				activeInteraction = null;
				return outcome;
			}
			case "view.select":
				detailItemId = intent.detailItemId;
				if (detailItemId !== null) watchId++;
				return selectViewFn();
			case "publication.consume": {
				let read: z.infer<typeof EnginePublicationSchema>;
				try {
					read = publicationFn();
				} catch (cause) {
					return {
						kind: "failed",
						error: readHostErrorFn(cause),
					};
				}
				const consumed = readFn("control", Skb2.Control["publication.consume"], {
					throughSequence: read.readSequence,
					viewRevision: read.viewRevision,
					resetRevision: read.resetRevision,
					navigationSequence: read.liveCurrentSpaceChanged?.sequence ?? null,
				});
				lastBoard = read.view.board;
				return consumed;
			}
			case "board.read": {
				const outcome = readFn(
					"query",
					Skb2.Query[intent.op],
					intent.space === undefined
						? {}
						: {
								space: intent.space,
							},
				);
				return outcome.kind === "accepted"
					? {
							...outcome,
							value: boardReadSchema.parse(outcome.value),
						}
					: outcome;
			}
			case "studio.boardText":
				return readFn(
					"query",
					Skb2.Query[intent.op],
					intent.space === undefined
						? {}
						: {
								space: intent.space,
							},
				);
			case "studio.instances": {
				const { op: _op, ...payload } = intent;
				return readFn("query", Skb2.Query[intent.op], payload);
			}
			case "studio.productionStatus":
				return readFn("query", Skb2.Query[intent.op], {
					ownerItemId: intent.ownerItemId,
				});
			case "studio.inspectState":
				return readFn("query", Skb2.Query[intent.op], {
					focus:
						intent.itemId === null
							? {
									kind: "world",
								}
							: {
									kind: "item",
									itemId: intent.itemId,
								},
				});
			case "checkpoint.restore": {
				const saved = readFn("query", Skb2.Query["checkpoint.save"], {});
				if (saved.kind !== "accepted") return saved;
				let restored: GameEngine;
				try {
					restored = constructFn({
						kind: "restore",
						checkpoint: saved.value,
					});
				} catch (cause) {
					return {
						kind: "refused",
						error: readHostErrorFn(cause),
					};
				}
				engine.free();
				engine = restored;
				// A restored Game mounts anew: preferences, then the Board observation.
				viewRevision = 0;
				detailItemId = null;
				activeInteraction = null;
				lastBoard = null;
				commandFn("session.preferences", preferences);
				selectViewFn();
				return {
					kind: "accepted",
					value: null,
					facts: [],
				};
			}
		}
	};

	// A publication the engine refuses (a faulty world's projection) is observed as its failure.
	const readViewFn = (): unknown => {
		try {
			return publicationFn().view;
		} catch (cause) {
			return {
				failed: readHostErrorFn(cause),
			};
		}
	};

	selectViewFn();
	return {
		kind: "created" as const,
		closeFn: () => engine.free(),
		engine: {
			applyFn,
			observeFn: ({ state, view }) => {
				const context = contextFn();
				return {
					session: {
						session: context.session,
						detailOwnerItemId: context.detail.ownerItemId,
						population: context.population,
					},
					...(state
						? {
								state: binding.decodeFn(engine.snapshot()),
							}
						: {}),
					...(view
						? {
								view: readViewFn(),
							}
						: {}),
				};
			},
		} satisfies ParityEngine,
	};
};

/**
 * Adapter over an engine binding, the SKB2 reference or the SKB3 candidate. It
 * drives the engine as `createEngineWorkerExecutionFx` and the Game Worker server do: the
 * Board is observed from bootstrap under one fixed observation revision, Detail
 * selection changes only the Detail, publications carry the last consumed Board
 * as their witness, origins pass the server's admission and a restored world
 * receives its session preferences before its Board is observed again.
 */
export const createParityEngineFn =
	(binding: ParityBinding): ParityEngineFactory =>
	(world) =>
		Effect.acquireRelease(
			Effect.sync(() => openFn(binding, world)),
			(opened) =>
				Effect.sync(() => {
					if (opened.kind === "created") opened.closeFn();
				}),
		).pipe(
			Effect.map((opened) =>
				opened.kind === "created"
					? {
							kind: "created" as const,
							engine: opened.engine,
						}
					: opened,
			),
		);
