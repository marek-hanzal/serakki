import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";
import { DropItemTestUids as U, interactionConfig } from "../support/dropItemTestConfig";

describe("C++ drop interaction identity", () => {
	it("commits a matching authored interaction and returns exact surviving actor identities", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(interactionConfig),
						source = fixture.spawnFn(U.water, 0),
						target = fixture.spawnFn(U.stone, 1);
					const { result } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						target: {
							kind: "slot",
							location: target.location,
							occupant: {
								itemId: target.id,
								revision: target.revision,
							},
						},
					});
					expect(result).toMatchObject({
						kind: "interaction",
						source: {
							itemId: source.id,
							previousRevision: source.revision,
							previousLocation: source.location,
							current: null,
						},
						target: {
							itemId: target.id,
							previousRevision: target.revision,
							previousLocation: target.location,
							current: {
								itemId: target.id,
								itemUid: U.stone,
								location: target.location,
							},
						},
						on: "apply",
						interactionUid: U.apply,
					});
					expect(fixture.readCheckpointFn().state.items.map(({ id }) => id)).toEqual([
						target.id,
					]);
				}),
			),
		);
	});
});
