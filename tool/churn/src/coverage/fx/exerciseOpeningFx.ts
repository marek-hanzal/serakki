import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { exerciseAllocationFx } from "./exerciseAllocationFx";
import { exerciseContactFx } from "./exerciseContactFx";
import { exerciseHoldFx } from "./exerciseHoldFx";
import { exerciseIntervalFx } from "./exerciseIntervalFx";
import { exerciseOrderFx } from "./exerciseOrderFx";
import { exerciseReceiveFx } from "./exerciseReceiveFx";
import { exerciseRunWhileFx } from "./exerciseRunWhileFx";
import { exerciseSpaceContactFx } from "./exerciseSpaceContactFx";

/** Shares the opening Ticks with the Inventory tree and frees the probe Boards before reuse. */
export const exerciseOpeningFx = (session: Session) =>
	Effect.gen(function* () {
		const contact = yield* exerciseContactFx(session);
		const spaceContact = yield* exerciseSpaceContactFx(session);
		const runWhile = yield* exerciseRunWhileFx(session);
		const order = yield* exerciseOrderFx(session);
		const receive = yield* exerciseReceiveFx(session);
		const interval = yield* exerciseIntervalFx(session);
		const hold = yield* exerciseHoldFx(session);
		const exerciseAllocationFn = yield* exerciseAllocationFx(session);
		const counts = {
			pinnedContacts: 0,
			resetContacts: 0,
			runWhileCycles: 0,
			orderCycles: 0,
			receiveCycles: 0,
			intervalCycles: 0,
			holdCycles: 0,
		};
		return {
			seedFn: (checkpoint: CheckpointSchema.Type) => {
				contact.seedFn(checkpoint.state);
				spaceContact.seedFn(checkpoint);
				const motion = runWhile.seedFn(checkpoint.state);
				const dispatch = order.seedFn(checkpoint.state);
				const incoming = receive.seedFn(checkpoint.state);
				interval.seedFn(checkpoint.state);
				const held = hold.seedFn(checkpoint.state);
				const { state: admitted } = session.observeFn();
				assert.deepEqual(admitted.jobs, [
					motion.leaving,
					motion.paid,
					dispatch,
					incoming.moverJob,
					held.job,
				]);
				assert.ok(
					admitted.items.every(
						({ id }) => id !== motion.oreId && id !== incoming.oreId && id !== held.oreId,
					),
					"The opening Jobs must pay their exact Ore before the first Tick.",
				);
			},
			beforeTickFn: (lastTick: number) => {
				if (lastTick !== 1) return;
				contact.clearFn();
				spaceContact.clearFn();
			},
			verifyFn: (checkpoint: CheckpointSchema.Type, tick: number) => {
				if (tick === 1) {
					contact.verifyFn(checkpoint.state);
					spaceContact.verifyFn(checkpoint);
					counts.pinnedContacts++;
					counts.resetContacts++;
				}
				const { state } = checkpoint;
				// Checkpoint rows follow Job IDs even when an older held Job outlives new Jobs.
				const jobs =
					tick <= 3
						? [
								...runWhile.verifyFn(state, tick),
								...order.verifyFn(state, tick),
								...receive.verifyFn(state, tick),
								...hold.verifyFn(state, tick),
							].toSorted((left, right) => left.id - right.id)
						: [];
				assert.deepEqual(state.jobs, jobs, `Wrong Job cohort after opening Tick ${tick}.`);
				if (tick <= 3) interval.verifyFn(checkpoint, tick);
				if (tick === 3) {
					counts.runWhileCycles++;
					counts.orderCycles++;
					counts.receiveCycles++;
					counts.intervalCycles++;
					counts.holdCycles++;
				}
			},
			clearFn: (state: CheckpointSchema.Type["state"]) => {
				runWhile.clearFn();
				order.clearFn();
				receive.clearFn();
				interval.clearFn();
				hold.clearFn(state);
				exerciseAllocationFn(state.spaces);
			},
			statsFn: () => counts,
		};
	});
