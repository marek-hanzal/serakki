import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { fixtureFn } from "./forceRemoveRuntimeItemFx.test/fixture";
import { JobTestUids } from "~test/production-job/support/jobTestConfig";

it("removes the exact owner and its paid work without disturbing surviving stateful Board identities", async () => {
	const { config, state, owner, survivor, peer } = fixtureFn();
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
					initial: {
						kind: "restore",
						checkpoint: {
							sequence: 0,
							identityCursor: 2000,
							random: [
								1,
								2,
								3,
								4,
							],
							state,
						},
					},
				});
				const before = fixture.readCheckpointFn();
				const terminal = before.state.items.find((item) => item.id === owner.id);
				expect(terminal).toBeDefined();
				const reply = fixture.commandFn({
					op: "cheat.removeItem",
					payload: {
						origin: {
							kind: "tool",
						},
						item: {
							itemId: owner.id,
							revision: owner.revision,
						},
					},
				});
				expect(reply.outcome).toEqual({
					kind: "ok",
					result: terminal,
				});
				const after = fixture.readCheckpointFn();
				expect(after.state.items).toEqual([
					survivor,
					peer,
				]);
				expect(after.state.jobs).toEqual([]);
				expect(reply.events).toEqual([
					{
						type: "item:disappeared",
						space: owner.location.space,
						itemId: owner.id,
						itemUid: owner.itemUid,
						location: owner.location,
					},
					{
						type: "job:aborted",
						space: owner.location.space,
						jobId: state.jobs[0]?.id,
						ownerItemId: owner.id,
						itemUid: owner.itemUid,
						productionUid: JobTestUids.line,
						reason: "owner-removed",
					},
					{
						type: "item:removed",
						snapshot: terminal,
					},
				]);
				expect(before.state.items).toHaveLength(3);
				expect(before.state.jobs).toHaveLength(1);
				expect(after.random).toEqual(before.random);
				expect(after.sequence).toBe(before.sequence + 1);
			}),
		),
	);
});
