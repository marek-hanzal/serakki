import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { HintProbe } from "../constant/HintProbe";
import { PrerequisiteProbe } from "../constant/PrerequisiteProbe";

/** Both status views retain the selected blocker while the active Job prevents another start. */
export const verifyHintsFx = (session: Session, state: CheckpointSchema.Type["state"]) =>
	Effect.sync(() => {
		const probe = state.items.find(({ itemUid }) => itemUid === Uids.coverageProbe);
		assert.ok(probe);
		const job = state.jobs.find(({ ownerItemId }) => ownerItemId === probe.id);
		assert.ok(job && job.productionUid === Uids.coverageJob);
		const result = session.readFn({
			op: "production.status",
			payload: {
				ownerItemId: probe.id,
			},
		});
		assert.equal(result.op, "production.status");
		const status = result.value.value;
		assert.equal(status.ownerItemId, probe.id);
		assert.equal(status.itemUid, Uids.coverageProbe);
		assert.deepEqual(status.location, probe.location);
		assert.deepEqual(
			status.jobs.map(({ jobId, productionUid }) => ({
				jobId,
				productionUid,
			})),
			[
				{
					jobId: job.id,
					productionUid: job.productionUid,
				},
			],
		);
		const lines = status.lines.filter(({ productionUid }) => productionUid !== Uids.coverageJob);
		assert.deepEqual(
			lines.map(({ productionUid, enabled, ruleBlockers, start }) => ({
				productionUid,
				enabled,
				ruleBlockers,
				start,
			})),
			[
				...HintProbe.gates,
				...PrerequisiteProbe.status,
			].map(({ conditionUid, lineUid, root, witness }) => {
				const blockers =
					witness === undefined
						? []
						: [
								{
									type: "availability-unmet",
									conditionUid,
									ruleSetUid: root.uid,
									...witness,
								},
							];
				return {
					productionUid: lineUid,
					enabled: witness === undefined,
					ruleBlockers: blockers,
					start: {
						allowed: false,
						blockers: [
							...blockers,
							{
								type: "owner-busy",
							},
						],
					},
				};
			}),
			"Report the selected Rule for each blocked recipe and no Rule blockers for an enabled recipe.",
		);
	});
