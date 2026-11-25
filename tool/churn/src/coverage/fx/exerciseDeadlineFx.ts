import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { DeadlineProbe } from "../constant/DeadlineProbe";

/** Confirms both wheels promote a far deadline and both Intervals deliver at their authored times. */
export const exerciseDeadlineFx = (session: Session, initial: CheckpointSchema.Type) =>
	Effect.sync(() => {
		const { durationMs, followupMs, beforeTicks } = DeadlineProbe;
		const owner = session.spawnFn(Uids.deadlineOwner, {
			space: initial.state.currentSpace,
			position: {
				x: 0,
				y: 0,
			},
		});
		const job = session.startJobFn(owner.id, Uids.deadlineJob);
		const checkpoint = session.observeFn(false);
		assert.equal(job.remainingMs, durationMs);
		assert.deepEqual(checkpoint.state.jobs, [
			job,
		]);
		assert.equal(owner.schedule?.[Uids.deadlineInterval]?.remainingMs, durationMs);
		assert.equal(owner.schedule?.[Uids.deadlineFollowup]?.remainingMs, followupMs);
		assert.equal(owner.counters?.[Uids.deadlineCounter]?.value, 0);

		const beforeMs = beforeTicks * SimulationStepMs;
		const firstTickMs = beforeMs + SimulationStepMs;
		const followupTickMs = firstTickMs + SimulationStepMs;
		const verifyFn = (
			observed: CheckpointSchema.Type,
			expected: {
				revision: number;
				value: number;
				elapsedMs: number;
				firstDueMs: number;
				followupDueMs: number;
			},
		) => {
			const live = observed.state.items.find(({ id }) => id === owner.id);
			assert.deepEqual(live, {
				...owner,
				revision: expected.revision,
				counters: {
					[Uids.deadlineCounter]: {
						value: expected.value,
						min: 0,
						max: 1,
					},
				},
				schedule: {
					[Uids.deadlineInterval]: {
						remainingMs: expected.firstDueMs - expected.elapsedMs,
					},
					[Uids.deadlineFollowup]: {
						remainingMs: expected.followupDueMs - expected.elapsedMs,
					},
				},
			});
			assert.deepEqual(observed.random, checkpoint.random);
			assert.ok(live);
			return live;
		};
		const beforeFn = () => {
			const waiting = session.observeFn(false);
			assert.deepEqual(waiting.state.jobs, [
				{
					...job,
					remainingMs: durationMs - beforeMs,
				},
			]);
			assert.equal(waiting.identityCursor, checkpoint.identityCursor);
			verifyFn(waiting, {
				revision: owner.revision,
				value: 0,
				elapsedMs: beforeMs,
				firstDueMs: durationMs,
				followupDueMs: followupMs,
			});
			return waiting;
		};
		const firstFn = () => {
			const settled = session.observeFn(false);
			assert.deepEqual(settled.state.jobs, []);
			/* Two writes back to zero require the Job to open the latch before the Interval closes it. */
			assert.equal(settled.identityCursor, checkpoint.identityCursor + 2);
			verifyFn(settled, {
				revision: checkpoint.identityCursor + 2,
				value: 0,
				elapsedMs: firstTickMs,
				firstDueMs: 2 * durationMs,
				followupDueMs: followupMs,
			});
			return settled;
		};
		const settleFn = () => {
			const settled = session.observeFn(false);
			assert.deepEqual(settled.state.jobs, []);
			assert.equal(settled.identityCursor, checkpoint.identityCursor + 3);
			const live = verifyFn(settled, {
				revision: checkpoint.identityCursor + 3,
				value: 1,
				elapsedMs: followupTickMs,
				firstDueMs: 2 * durationMs,
				followupDueMs: 2 * followupMs,
			});
			session.removeFn(live);
			session.setTimeFn(initial.state.timeOfDayMs);
			const clean = session.observeFn(false);
			assert.deepEqual(clean.state, initial.state);
			return clean;
		};
		return {
			checkpoint,
			beforeFn,
			firstFn,
			settleFn,
		};
	});
