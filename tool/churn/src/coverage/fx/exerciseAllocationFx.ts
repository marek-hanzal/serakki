import assert from "node:assert/strict";
import { Effect } from "effect";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { AllocationProbe } from "../constant/AllocationProbe";

/** A held pin prevents payment, then two earlier material assignments must move to admit the Job. */
export const exerciseAllocationFx = (session: Session) =>
	Effect.sync(() => (spaces: CheckpointSchema.Type["state"]["spaces"]) => {
		const board = spaces.find(({ creatingDef }) => creatingDef === Uids.orderBoard);
		assert.ok(board);
		const {
			session: { currentSpace },
		} = session.view.contextFn();
		const spawnFn = (itemUid: number, x: number) =>
			session.spawnFn(itemUid, {
				space: board.id,
				position: {
					x,
					y: 0,
				},
			});
		const owner = spawnFn(Uids.assemblyBench, 0);
		const [blank, bracket, collar, pin] = AllocationProbe.stock.map(({ uid }, index) =>
			spawnFn(uid, index + 1),
		);
		assert.ok(blank && bracket && collar && pin);
		session.selectFn(board.id);
		const hold = session.player.holdFn(pin);
		const lineFn = () => {
			const reply = session.readFn({
				op: "production.status",
				payload: {
					ownerItemId: owner.id,
				},
			});
			assert.ok(reply.op === "production.status" && reply.value.value.jobs.length === 0);
			const [line] = reply.value.value.lines;
			assert.ok(line && line.productionUid === Uids.assemblyLine);
			return line;
		};
		const blocked = lineFn();
		assert.deepEqual(
			blocked.inputs.map(({ availableQuantity }) => availableQuantity),
			[
				1,
				1,
				1,
				0,
			],
		);
		assert.deepEqual(blocked.start, {
			allowed: false,
			blockers: [
				{
					type: "missing-material",
					inputIndex: 3,
					missingQuantity: 1,
				},
			],
		});
		const withheld = session.view.contextFn();
		const stockFn = () => {
			const reply = session.readFn({
				op: "item.instances",
				payload: {
					space: board.id,
				},
			});
			assert.ok(reply.op === "item.instances");
			return reply.value.value.instances;
		};
		const heldStock = stockFn();
		const failure = [
			EngineErrorCode.LineRunUnavailableError,
			[
				Skb3.FailureField.ownerItemId,
				owner.id,
			],
			[
				Skb3.FailureField.productionUid,
				Uids.assemblyLine,
			],
			[
				Skb3.FailureField.reason,
				"input-unavailable",
			],
			[
				Skb3.FailureField.inputIndex,
				3,
			],
		];
		assert.throws(() => session.startJobFn(owner.id, Uids.assemblyLine), {
			message: JSON.stringify(failure),
		});
		assert.deepEqual(session.view.contextFn(), withheld);
		assert.deepEqual(stockFn(), heldStock);
		assert.deepEqual(lineFn(), blocked);
		session.player.cancelFn(hold);
		const ready = lineFn();
		assert.deepEqual(
			ready.inputs.map(({ availableQuantity }) => availableQuantity),
			[
				1,
				1,
				1,
				1,
			],
		);
		assert.deepEqual(ready.start, {
			allowed: true,
			blockers: [],
		});
		const previous = session.view.readFn();
		assert.ok(previous.view.board && previous.view.board.space === board.id);
		session.view.consumeFn(previous);
		const { population } = session.view.contextFn();
		const job = session.startJobFn(owner.id, Uids.assemblyLine);
		const paid = session.view.readFn(previous.view.board);
		assert.deepEqual(
			paid.view.hints.filter(({ kind }) => kind === "material-consumed"),
			[
				blank,
				collar,
				pin,
				bracket,
			].map(({ id }) => ({
				kind: "material-consumed",
				sequence: paid.readSequence,
				space: board.id,
				sourceItemId: id,
				ownerItemId: owner.id,
			})),
		);
		assert.deepEqual(
			paid.view.board?.actors.map(({ id }) => id),
			[
				owner.id,
			],
		);
		assert.equal(session.view.contextFn().population.items, population.items - 4);
		session.view.consumeFn(paid);
		session.cancelFn(job);
		assert.equal(session.view.contextFn().population.jobs, population.jobs);
		session.removeFn(owner);
		session.selectFn(currentSpace);
	});
