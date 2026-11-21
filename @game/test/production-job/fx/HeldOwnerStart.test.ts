import { Effect } from "effect";
import { expect, it } from "vitest";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

const L = {
	idle: 801,
	gated: 802,
	nighttime: 1003,
} as const;
const lineFn = (uid: number, available?: number) => ({
	uid,
	title: "Work",
	ui: "default" as const,
	runtimeMs: 100,
	input: [],
	available,
	outcome: {
		type: "sequence" as const,
		outcome: [],
	},
});

it("refuses a held owner before paid-work exclusion and a false Available without changing the World", async () => {
	const config = createJobTestConfig();
	config.items[U.forge].production = {
		lines: [
			lineFn(L.idle),
			// The authored noon start keeps this Nighttime gate false for the whole scenario.
			lineFn(L.gated, L.nighttime),
		],
	};
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Held owner fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDropFixtureFx(config),
					owner = fixture.readCheckpointFn().state.items[0];
				if (owner === undefined) throw new Error("Held owner fixture lost its owner.");
				const startFn = (productionUid: number) =>
					fixture.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid,
						},
					});
				const held = [
					EngineErrorCode.ItemHeldError,
					[
						Skb2.FailureField.itemId,
						owner.id,
					],
				];
				const idleHold = fixture.holdFn(owner);
				const before = fixture.readCheckpointFn();
				for (const productionUid of [
					L.idle,
					L.gated,
				]) {
					const refused = startFn(productionUid);
					expect(refused.outcome).toEqual({
						kind: "error",
						error: held,
					});
					expect(refused.identityCursor).toBe(before.identityCursor);
					expect(fixture.readCheckpointFn()).toEqual(before);
				}
				fixture.resultFn(
					fixture.commandFn({
						op: "interaction.release",
						payload: idleHold,
					}),
				);
				fixture.resultFn(startFn(L.idle));
				const job = fixture.readCheckpointFn().state.jobs[0];
				if (job === undefined) throw new Error("Held owner fixture lost its paid work.");
				const busyHold = fixture.holdFn(owner);
				expect(startFn(L.gated).outcome).toEqual({
					kind: "error",
					error: held,
				});
				fixture.resultFn(
					fixture.commandFn({
						op: "interaction.release",
						payload: busyHold,
					}),
				);
				expect(startFn(L.gated).outcome).toEqual({
					kind: "error",
					error: [
						EngineErrorCode.JobOwnerBusyError,
						[
							Skb2.FailureField.ownerItemId,
							owner.id,
						],
						[
							Skb2.FailureField.jobIds,
							[
								job.id,
							],
						],
					],
				});
			}),
		),
	);
});
