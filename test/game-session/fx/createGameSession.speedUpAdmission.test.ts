import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createSessionFixtureFx } from "./createGameSession.test/fixture";

describe("C++ session Speed up admission", () => {
	it("admits independent owner jobs before one shared manual Tick settles them", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { commandFx, checkpointFx } = yield* createSessionFixtureFx();
					yield* commandFx({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: true,
						},
					});
					yield* commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 1,
						},
					});
					const owners = (yield* checkpointFx).state.items.filter(
						(item) => item.itemUid === 1,
					);
					expect(owners).toHaveLength(2);
					yield* Effect.all(
						owners.map((owner) =>
							commandFx({
								op: "production.start",
								payload: {
									origin: {
										kind: "tool",
									},
									ownerItemId: owner.id,
									productionUid: 30,
								},
							}),
						),
						{
							concurrency: "unbounded",
						},
					);
					expect((yield* checkpointFx).state.jobs.map((job) => job.ownerItemId)).toEqual(
						owners.map((item) => item.id),
					);
					yield* commandFx({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					});
					const after = yield* checkpointFx;
					expect(after.state.jobs).toEqual([]);
					expect(after.state.items.filter((item) => item.itemUid === 2)).toHaveLength(2);
				}),
			),
		);
	});
});
