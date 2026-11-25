import assert from "node:assert/strict";
import { Effect } from "effect";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

/** Two Refine starts compete with relocation for one local Billet each, before one shared Tick. */
export const materialRaceFx = (
	session: Session,
	spaces: CheckpointSchema.Type["state"]["spaces"],
	first: "start-first" | "move-first",
) =>
	Effect.sync(() => {
		const workshop = spaces.find(({ creatingDef }) => creatingDef === Uids.orderBoard);
		const transfer = spaces.find(({ creatingDef }) => creatingDef === Uids.intervalBoard);
		assert.ok(workshop && transfer);
		const locationFn = (space: number, x: number) => ({
			space,
			position: {
				x,
				y: 0,
			},
		});
		const stockFn = (space: number) => {
			const reply = session.readFn({
				op: "item.instances",
				payload: {
					space,
				},
			});
			assert.ok(reply.op === "item.instances");
			return reply.value.value.instances;
		};
		assert.equal(stockFn(workshop.id).length, 0);
		assert.equal(stockFn(transfer.id).length, 0);
		const destination = locationFn(transfer.id, 0);
		const contestFn = (x: number, order: typeof first) => {
			const owner = session.spawnFn(Uids.producer, locationFn(workshop.id, x));
			const billet = session.spawnFn(Uids.billet, locationFn(workshop.id, 2));
			if (order === "start-first") {
				const before = session.view.contextFn();
				const job = session.startJobFn(owner.id, Uids.refine);
				assert.equal(job.remainingMs, SimulationStepMs);
				const paid = session.view.contextFn();
				assert.equal(paid.population.jobs, before.population.jobs + 1);
				assert.equal(paid.population.items, before.population.items - 1);
				assert.throws(() => session.moveFn(billet, locationFn(transfer.id, 1)), {
					message: JSON.stringify([
						EngineErrorCode.ItemNotFoundError,
						[
							Skb3.FailureField.itemId,
							billet.id,
						],
					]),
				});
				assert.deepEqual(session.view.contextFn(), paid);
			} else {
				session.moveFn(billet, destination);
				const moved = session.view.contextFn();
				assert.throws(() => session.startJobFn(owner.id, Uids.refine), {
					message: JSON.stringify([
						EngineErrorCode.LineRunUnavailableError,
						[
							Skb3.FailureField.ownerItemId,
							owner.id,
						],
						[
							Skb3.FailureField.productionUid,
							Uids.refine,
						],
						[
							Skb3.FailureField.reason,
							"input-unavailable",
						],
						[
							Skb3.FailureField.inputIndex,
							0,
						],
					]),
				});
				assert.deepEqual(session.view.contextFn(), moved);
			}
			return billet.id;
		};
		// Place the only eligible local Billet just before each contest. The first contest leaves the cell free.
		const startFirst = first === "start-first";
		const firstBillet = contestFn(0, first);
		const secondBillet = contestFn(4, startFirst ? "move-first" : "start-first");
		const moved = startFirst ? secondBillet : firstBillet;
		const retired = startFirst ? firstBillet : secondBillet;
		const beforeTick = stockFn(workshop.id);
		assert.equal(beforeTick.length, 2);
		assert.ok(beforeTick.every(({ itemUid }) => itemUid === Uids.producer));
		const verifyStockFn = () => {
			const [billet, extra] = stockFn(transfer.id);
			assert.ok(billet && !extra && billet.itemUid === Uids.billet);
			assert.equal(billet.itemId, moved);
			assert.deepEqual(billet.location, destination);
		};
		verifyStockFn();
		return () => {
			assert.equal(
				session.view.contextFn().population.jobs,
				0,
				"Refine Jobs must settle before cleanup.",
			);
			verifyStockFn();
			const items = stockFn(workshop.id);
			const [output, extra] = items.filter(({ itemUid }) => itemUid === Uids.finished);
			assert.ok(output && !extra && items.length === 3);
			assert.ok(items.every(({ itemId }) => itemId !== retired));
			assert.deepEqual(output.location, locationFn(workshop.id, startFirst ? 1 : 3));
			session.expectOccupiedFn(moved, output.location);
			session.expectOccupiedFn(output.itemId, destination);
			session.resetFn(workshop);
			session.resetFn(transfer);
		};
	});
