import assert from "node:assert/strict";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";

type State = CheckpointSchema.Type["state"];
type Item = State["items"][number];

/** Exercises Open, stale clicks, single activation under double-click and the tool activation path. */
export const exerciseActionFx = (session: Session) =>
	Effect.sync(() => {
		let action:
			| {
					item: Item;
					jobId: number;
			  }
			| undefined;
		const expectNoChangeFn = (item: Item, expected: number) => {
			const before = session.view.contextFn();
			assert.equal(session.player.activateFn(item), expected);
			assert.deepEqual(session.view.contextFn(), before);
		};
		const jobsFn = (item: Item) => {
			const read = session.readFn({
				op: "production.status",
				payload: {
					ownerItemId: item.id,
				},
			});
			assert.ok(read.op === "production.status");
			return read.value.value.jobs;
		};
		return {
			openFn: (workshop: Item) => expectNoChangeFn(workshop, Skb3.ActivationResult.OpenDetail),
			startFn: (oldPosition: Item) => {
				assert.equal(action, undefined);
				expectNoChangeFn(oldPosition, Skb3.ActivationResult.Stale);
				const item = session.spawnFn(Uids.benchSwitch, {
					space: oldPosition.location.space,
					position: {
						x: 2,
						y: 0,
					},
				});
				const { board } = session.view.readFn().view;
				assert.equal(board?.actors.find(({ id }) => id === item.id)?.shortcutAvailable, true);
				assert.equal(session.player.activateFn(item), Skb3.ActivationResult.Accepted);
				const [job, extra] = jobsFn(item);
				assert.ok(job && !extra);
				assert.equal(job.productionUid, Uids.benchSwitchLine);
				assert.equal(job.remainingMs, SimulationStepMs);
				assert.equal(job.durationMs, SimulationStepMs);
				expectNoChangeFn(item, Skb3.ActivationResult.OpenDetail);
				assert.deepEqual(jobsFn(item), [
					job,
				]);
				action = {
					item,
					jobId: job.jobId,
				};
			},
			finishedFn: (state: State) => {
				assert.ok(action);
				const { item, jobId } = action;
				const live = state.items.find(({ id }) => id === item.id);
				assert.ok(live && live.itemUid === item.itemUid && live.revision > item.revision);
				assert.deepEqual(live.location, item.location);
				assert.deepEqual(live.counters, {
					[Uids.benchSwitchCounter]: {
						value: 1,
						min: 0,
					},
				});
				assert.ok(
					state.jobs.every(({ id, ownerItemId }) => id !== jobId && ownerItemId !== item.id),
				);
				return live;
			},
			clearFn: (state: State) => {
				const item = state.items.find(({ id }) => id === action?.item.id);
				assert.ok(item && action);
				const job = session.activateFn(item);
				assert.equal(job.ownerItemId, item.id);
				assert.equal(job.productionUid, Uids.benchSwitchLine);
				assert.equal(job.remainingMs, SimulationStepMs);
				assert.ok(job.id > action.jobId);
				session.cancelFn(job);
				assert.deepEqual(jobsFn(item), []);
				session.removeFn(item);
				action = undefined;
			},
		} as const;
	});
