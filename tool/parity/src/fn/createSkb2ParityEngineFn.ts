// long-file: 432 lines; one adapter: the reference protocol state (epochs, watch, interaction and view revisions) and the intent dispatch that stamps it share one lifetime.
import { z } from "zod";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { EngineWorkerPublishedViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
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
// Read as data: the product schema also enforces session invariants (a started
// world), and parity must observe worlds whose start was refused.
const contextSchema = z.object({
	boardEpoch: z.number(),
	session: z.unknown(),
	detail: z.object({
		watchId: z.number().nullable(),
		ownerItemId: z.number().nullable(),
	}),
	population: z.unknown(),
});
const envelopeSchema = z.strictObject({
	readSequence: z.number(),
	identityCursor: z.number(),
	value: z.unknown(),
});
const publicationSchema = z.strictObject({
	readSequence: z.number(),
	viewRevision: z.number(),
	simulationStep: z.number(),
	reset: z.boolean(),
	resetRevision: z.number(),
	liveCurrentSpaceChanged: z
		.strictObject({
			sequence: z.number(),
		})
		.nullable(),
	view: EngineWorkerPublishedViewSchema,
});

/**
 * Adapter over the SKB2 engine (the reference while it exists). It owns every
 * protocol stamp the Game Worker would supply, so intents stay engine-neutral.
 */
export const createSkb2ParityEngineFn =
	(binding: EngineBinding): ParityEngineFactory =>
	(world) => {
		const readHostErrorFn = (cause: unknown): unknown => {
			const parsed = hostErrorSchema.safeParse(cause);
			if (!parsed.success) throw cause;
			return parsed.data.nativeError === undefined
				? {
						code: parsed.data.code,
					}
				: binding.decodeFn(parsed.data.nativeError);
		};
		const constructFn = (initial: unknown, preferences: ParityWorld["preferences"]) =>
			binding.createFn(
				binding.encodeFn({
					config: world.config,
					preferences,
					initial,
				}),
			);
		let engine: GameEngine;
		try {
			engine = constructFn(world.initial, world.preferences);
		} catch (cause) {
			return {
				kind: "refused",
				error: readHostErrorFn(cause),
			};
		}
		let preferences = world.preferences;
		let interactionId = 0,
			activeInteraction: number | null = null,
			targetRevision = 0,
			viewRevision = 0,
			watchId = 0;

		const commandFn = (op: keyof typeof Skb2.Command, payload: unknown): ParityOutcome => {
			const reply = NativeCommandReplySchema.parse(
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
					value: op === Skb2.Query["checkpoint.save"] ? raw : envelopeSchema.parse(raw).value,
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
		const originFn = (origin: "board" | "detail" | "tool") => {
			if (origin === "tool")
				return {
					kind: "tool",
				};
			const context = contextFn();
			return origin === "board"
				? {
						kind: "board",
						boardEpoch: context.boardEpoch,
					}
				: {
						kind: "detail",
						watchId: context.detail.watchId ?? 0,
					};
		};
		const boardItemFn = ({ itemId, itemUid, location }: ParityItem) => ({
			itemId,
			itemUid,
			location,
		});
		const targetFn = ({ location, occupant }: ParityTarget) => ({
			kind: "slot",
			location,
			occupant,
		});
		const ownerFn = (origin: "board" | "detail" | "tool", owner: ParityItem) =>
			origin === "tool"
				? {
						origin: originFn(origin),
						ownerItemId: owner.itemId,
					}
				: {
						origin: originFn(origin),
						ownerItemId: owner.itemId,
						ownerIdentity: {
							itemUid: owner.itemUid,
							location: owner.location,
						},
					};
		const publicationFn = () =>
			publicationSchema.parse(
				binding.decodeFn(
					engine.query(
						binding.encodeFn({
							op: Skb2.Query["publication.read"],
							payload: {
								previousBoard: null,
							},
						}),
					),
				),
			);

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
				case "cheat.removeItem":
					return commandFn(
						"ui.cheat.removeItem",
						intent.origin === "tool"
							? {
									origin: originFn("tool"),
									item: intent.item,
								}
							: {
									origin: originFn("board"),
									item: boardItemFn(intent.item),
								},
					);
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
					return commandFn(intent.origin === "tool" ? "production.start" : "ui.production.start", {
						...ownerFn(intent.origin, intent.owner),
						productionUid: intent.productionUid,
					});
				case "production.cancelJob":
					return commandFn(
						intent.origin === "tool" ? "production.cancelJob" : "ui.production.cancelJob",
						{
							...ownerFn(intent.origin, intent.owner),
							jobId: intent.jobId,
						},
					);
				case "item.activate":
					return commandFn("ui.item.activate", {
						origin: originFn(intent.origin),
						item: boardItemFn(intent.item),
					});
				case "interaction.start": {
					const id = ++interactionId;
					const outcome = commandFn("ui.interaction.start", {
						interactionId: id,
						origin: originFn(intent.origin),
						source: boardItemFn(intent.source),
					});
					if (outcome.kind === "accepted" && outcome.value === true) activeInteraction = id;
					return outcome;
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
				case "interaction.drop":
					return commandFn("ui.interaction.execute", {
						kind: "semantic",
						origin: originFn(intent.origin),
						source: boardItemFn(intent.source),
						target: targetFn(intent.target),
					});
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
					viewRevision++;
					return readFn("control", Skb2.Control["view.set"], {
						viewRevision,
						boardObservationRevision: viewRevision,
						detail:
							intent.detailItemId === null
								? null
								: {
										watchId: ++watchId,
										target: {
											kind: "instance",
											itemId: intent.detailItemId,
										},
									},
					});
				case "publication.consume": {
					const read = publicationFn();
					return readFn("control", Skb2.Control["publication.consume"], {
						throughSequence: read.readSequence,
						viewRevision: read.viewRevision,
						resetRevision: read.resetRevision,
						navigationSequence: read.liveCurrentSpaceChanged?.sequence ?? null,
					});
				}
				case "board.read":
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
					try {
						const restored = constructFn(
							{
								kind: "restore",
								checkpoint: saved.value,
							},
							preferences,
						);
						engine.free();
						engine = restored;
						activeInteraction = null;
						return {
							kind: "accepted",
							value: null,
							facts: [],
						};
					} catch (cause) {
						return {
							kind: "refused",
							error: readHostErrorFn(cause),
						};
					}
				}
			}
		};

		return {
			kind: "created",
			engine: {
				apply: applyFn,
				observe: ({ state, view }) => {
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
									view: publicationFn().view,
								}
							: {}),
					};
				},
				free: () => engine.free(),
			} satisfies ParityEngine,
		};
	};
