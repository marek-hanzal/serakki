import assert from "node:assert/strict";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { NativeDropItemResultSchema } from "~/engine-worker/schema/NativeDropItemResultSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
import type { Player } from "../type/Player";
import type { View } from "../type/View";

type Item = CheckpointSchema.Type["state"]["items"][number];

/** Sends the same Board gestures and Drop intents as the player across SKB3. */
export const playerFx = (
	commandFn: (op: number, payload: unknown) => unknown,
	controlFn: (op: number, payload: unknown) => unknown,
	view: View,
) =>
	Effect.sync((): Player => {
		let interactionId = 0;
		const originFn = (item: Item) => {
			const { boardEpoch, session } = view.contextFn();
			assert.equal(item.location.space, session.currentSpace);
			return {
				kind: "board",
				boardEpoch,
			} as const;
		};
		const gestureFn = () => view.readFn().view.interaction;
		const slotFn = (
			location: BoardLocationSchema.Type,
			occupant?: Item,
		): NonNullable<GameWorkerProtocolSchema.InteractionTarget["target"]> => ({
			kind: "slot",
			location,
			occupant: occupant
				? {
						itemId: occupant.id,
						itemUid: occupant.itemUid,
					}
				: null,
		});
		const executeDropFn = (payload: unknown) =>
			NativeDropItemResultSchema.parse(commandFn(Skb3.Command["ui.interaction.execute"], payload));
		const dropFn: Player["dropFn"] = (id, location, occupant) => {
			const result = executeDropFn({
				kind: "active",
				interactionId: id,
				target: slotFn(location, occupant),
			});
			assert.equal(gestureFn(), null);
			return result;
		};
		return {
			setSimpleModeFn: (simpleMode) => {
				assert.equal(
					commandFn(Skb3.Command["session.preferences"], {
						simpleMode,
					}),
					null,
				);
			},
			activateFn: (item) => {
				const result = commandFn(Skb3.Command["ui.item.activate"], {
					origin: originFn(item),
					item: {
						itemId: item.id,
						itemUid: item.itemUid,
						location: item.location,
					},
				});
				assert.ok(typeof result === "number");
				return result;
			},
			cancelJobFn: (item, jobId) => {
				const { detail } = view.contextFn();
				assert.ok(detail.watchId !== null && detail.ownerItemId === item.id);
				const result = commandFn(Skb3.Command["ui.production.cancelJob"], {
					origin: {
						kind: "detail",
						watchId: detail.watchId,
					},
					ownerItemId: item.id,
					ownerIdentity: {
						itemUid: item.itemUid,
						location: item.location,
					},
					jobId,
				});
				assert.ok(typeof result === "boolean");
				return result;
			},
			startJobFn: (item, productionUid) =>
				JobSchema.parse(
					commandFn(Skb3.Command["ui.production.start"], {
						origin: originFn(item),
						ownerItemId: item.id,
						ownerIdentity: {
							itemUid: item.itemUid,
							location: item.location,
						},
						productionUid,
					}),
				),
			holdFn: (item) => {
				const id = ++interactionId;
				assert.equal(
					commandFn(Skb3.Command["ui.interaction.start"], {
						interactionId: id,
						origin: originFn(item),
						source: {
							itemId: item.id,
							itemUid: item.itemUid,
							location: item.location,
						},
					}),
					true,
				);
				return id;
			},
			cancelFn: (id) => {
				commandFn(Skb3.Command["ui.interaction.cancel"], {
					interactionId: id,
				});
			},
			hoverFn: (id, location, occupant) => {
				assert.deepEqual(
					controlFn(Skb3.Control["interaction.target"], {
						interactionId: id,
						targetRevision: 1,
						target: slotFn(location, occupant),
					}),
					{},
				);
				const gesture = gestureFn();
				assert.ok(gesture?.state === "active" && gesture.interactionId === id);
				assert.equal(gesture.targetRevision, 1);
				return gesture;
			},
			dropFn,
			directDropFn: (kind, source, location, occupant) =>
				executeDropFn(
					kind === "semantic"
						? {
								kind,
								origin: originFn(source),
								source: {
									itemId: source.id,
									itemUid: source.itemUid,
									location: source.location,
								},
								target: slotFn(location, occupant),
							}
						: {
								kind,
								source: {
									itemId: source.id,
									revision: source.revision,
									location: source.location,
								},
								target: {
									kind: "slot",
									location,
									occupant: occupant
										? {
												itemId: occupant.id,
												revision: occupant.revision,
											}
										: null,
								},
							},
				),
			swapFn: (id, source, target) => {
				const slot = slotFn(target.location, target);
				assert.deepEqual(
					controlFn(Skb3.Control["interaction.target"], {
						interactionId: id,
						targetRevision: 2,
						target: slot,
					}),
					{},
				);
				assert.deepEqual(
					controlFn(Skb3.Control["interaction.target"], {
						interactionId: id,
						targetRevision: 1,
						target: null,
					}),
					{},
				);
				const gesture = gestureFn();
				assert.ok(gesture?.state === "active" && gesture.interactionId === id);
				assert.equal(gesture.targetRevision, 2);
				assert.deepEqual(gesture.preview, {
					kind: "swap",
				});
				const result = dropFn(id, target.location, target);
				assert.ok(result.kind === "swap");
				assert.deepEqual(result.source, {
					itemId: source.id,
					previousLocation: source.location,
					location: target.location,
					revision: result.source.revision,
				});
				assert.deepEqual(result.target, {
					itemId: target.id,
					previousLocation: target.location,
					location: source.location,
					revision: result.target.revision,
				});
				assert.ok(
					result.source.revision > source.revision && result.target.revision > target.revision,
				);
				return result;
			},
		};
	});
