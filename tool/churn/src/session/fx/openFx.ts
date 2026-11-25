import assert from "node:assert/strict";
import { Effect } from "effect";
import { z } from "zod";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { readEngineWorkerQueryFn } from "~/engine-worker/fn/readEngineWorkerQueryFn";
import { EngineReadReplySchema } from "~/engine-worker/schema/EngineReadReplySchema";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { openSessionFx } from "../../../../engine-run/src/session/fx/openSessionFx";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { createWorldFn } from "../../world/fn/createWorldFn";
import type { Session } from "../type/Session";
import { observeFx } from "./observeFx";
import { playerFx } from "./playerFx";
import { restoreFx } from "./restoreFx";
import { viewFx } from "./viewFx";

const origin = {
	kind: "tool",
} as const;
const MoveReplySchema = z.strictObject({
	itemId: RuntimeIdSchema,
	itemUid: IdSchema,
	previousLocation: BoardLocationSchema,
	location: BoardLocationSchema,
});

/** Opens one native Session and keeps the tool's SKB3 admission and publication in one place. */
export const openFx = (scenario: ScenarioSchema.Type, addon: string) =>
	Effect.gen(function* () {
		const {
			binding,
			engine: fresh,
			config,
		} = yield* openSessionFx(createWorldFn(scenario), scenario.seed, addon);
		let engine = fresh;
		let commands = 0;
		let publications = 0;
		let restores = 0;
		const admitFn = (reply: Uint8Array) => {
			const { outcome } = NativeCommandReplySchema.parse(binding.decodeFn(reply));
			if (outcome.kind === "error") throw new Error(JSON.stringify(outcome.error));
			commands++;
			return outcome.result;
		};
		const rawCommandFn = (op: number, payload: unknown) =>
			engine.command(
				binding.encodeFn({
					op,
					payload,
				}),
			);
		const commandFn = (op: number, payload: unknown) => admitFn(rawCommandFn(op, payload));
		const queryFn = (op: number, payload: unknown) =>
			binding.decodeFn(
				engine.query(
					binding.encodeFn({
						op,
						payload,
					}),
				),
			);
		const controlFn = (op: number, payload: unknown) =>
			EngineReadReplySchema.parse(
				binding.decodeFn(
					engine.control(
						binding.encodeFn({
							op,
							payload,
						}),
					),
				),
			).value;
		const encodeAdvanceFn = (steps: number) =>
			binding.encodeFn({
				op: Skb3.Command["simulation.advance"],
				payload: {
					steps,
				},
			});
		const tick = encodeAdvanceFn(1);
		const measureAdvanceFn = (message: Uint8Array, steps: number) => {
			const before = performance.now();
			const reply = engine.command(message);
			const elapsedMs = performance.now() - before;
			assert.equal(admitFn(reply), steps * SimulationStepMs);
			return elapsedMs;
		};
		const view = yield* viewFx(queryFn, controlFn);
		const observeFn: Session["observeFn"] = (expectedReset) => {
			const checkpoint = Effect.runSync(observeFx(queryFn, view, expectedReset));
			publications++;
			return checkpoint;
		};
		const session: Session = {
			player: yield* playerFx(commandFn, controlFn, view),
			view,
			startFn: () => {
				commandFn(Skb3.Command["game.start"], {});
				view.mountFn();
			},
			tickFn: () => measureAdvanceFn(tick, 1),
			advanceFn: (steps) => measureAdvanceFn(encodeAdvanceFn(steps), steps),
			selectFn: (space) => {
				commandFn(Skb3.Command["space.select"], {
					space,
				});
			},
			setTimeFn: (timeOfDayMs) => {
				commandFn(Skb3.Command["world.setTime"], {
					timeOfDayMs,
				});
			},
			spawnFn: (itemUid, location) => {
				const item = StateItemSchema.parse(
					commandFn(Skb3.Command["item.spawn"], {
						itemUid,
						origin: location,
					}),
				);
				assert.equal(item.itemUid, itemUid);
				assert.deepEqual(item.location, location);
				return item;
			},
			moveFn: (item, location) => {
				const moved = MoveReplySchema.parse(
					commandFn(Skb3.Command["item.relocate"], {
						itemId: item.id,
						location,
					}),
				);
				assert.deepEqual(moved, {
					itemId: item.id,
					itemUid: item.itemUid,
					previousLocation: item.location,
					location,
				});
			},
			expectOccupiedFn: (itemId, location) => {
				const { outcome } = NativeCommandReplySchema.parse(
					binding.decodeFn(
						rawCommandFn(Skb3.Command["item.relocate"], {
							itemId,
							location,
						}),
					),
				);
				assert.deepEqual(
					outcome,
					{
						kind: "error",
						error: [
							EngineErrorCode.PlacementUnavailableError,
							[
								Skb3.FailureField.reason,
								"board:full",
							],
						],
					},
					"The occupied cell must stay unavailable.",
				);
			},
			removeFn: ({ id, revision, itemUid, location }) => {
				const removed = StateItemSchema.parse(
					commandFn(Skb3.Command["item.remove"], {
						origin,
						item: {
							itemId: id,
							revision,
						},
					}),
				);
				assert.equal(removed.id, id);
				assert.equal(removed.itemUid, itemUid);
				assert.deepEqual(removed.location, location);
			},
			resetFn: ({ id, creatingDef }) => {
				commandFn(Skb3.Command["space.reset"], {
					space: id,
					spaceUid: creatingDef,
				});
			},
			activateFn: (item) =>
				JobSchema.parse(
					commandFn(Skb3.Command["item.activate"], {
						origin,
						item: {
							itemId: item.id,
							itemUid: item.itemUid,
							location: item.location,
						},
					}),
				),
			startJobFn: (ownerItemId, productionUid) => {
				const job = JobSchema.parse(
					commandFn(Skb3.Command["production.start"], {
						origin,
						ownerItemId,
						productionUid,
					}),
				);
				assert.equal(job.ownerItemId, ownerItemId);
				assert.equal(job.productionUid, productionUid);
				return job;
			},
			cancelFn: ({ id, ownerItemId }) => {
				assert.equal(
					commandFn(Skb3.Command["production.cancelJob"], {
						origin,
						ownerItemId,
						jobId: id,
					}),
					true,
				);
			},
			readFn: (operation) =>
				readEngineWorkerQueryFn({
					config,
					operation,
					reply: queryFn(Skb3.Query[operation.op], operation.payload),
				}),
			observeFn,
			restoreFn: () => {
				const previous = engine;
				engine = Effect.runSync(restoreFx(binding, previous, readCoreGameConfigFn(config)));
				previous.free();
				view.mountFn();
				const checkpoint = observeFn(true);
				restores++;
				return checkpoint;
			},
			statsFn: () => ({
				commands,
				publications,
				restores,
			}),
			freeFn: () => engine.free(),
		};
		return session;
	});
