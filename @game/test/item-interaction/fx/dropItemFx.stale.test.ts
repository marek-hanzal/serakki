import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";
import {
	DropItemTestUids as U,
	emptyLocation,
	occupiedLocation,
} from "../support/dropItemTestConfig";

describe("C++ drop stale and ignored identity", () => {
	it("ignores the same location without revising the item", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(),
						source = fixture.spawnFn(U.water, 0);
					const before = fixture.readCheckpointFn();
					const { result, reply } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						target: {
							kind: "slot",
							location: source.location,
							occupant: {
								itemId: source.id,
								revision: source.revision,
							},
						},
					});
					expect(result).toEqual({
						kind: "ignored",
						reason: "same-location",
						itemId: source.id,
						location: source.location,
					});
					expect(reply.events).toEqual([]);
					expect(fixture.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	});
	it("rejects a stale source location instead of moving from a different live slot", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(),
						source = fixture.spawnFn(U.water, 0);
					const before = fixture.readCheckpointFn();
					const { result } = fixture.dropFn({
						kind: "exact",
						source: {
							...exactReferenceFn(source),
							location: occupiedLocation(source.location.space),
						},
						target: {
							kind: "slot",
							location: emptyLocation(source.location.space),
							occupant: null,
						},
					});
					expect(result).toEqual({
						kind: "reject",
						reason: "stale-source",
						itemId: source.id,
					});
					expect(fixture.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	});
	it("rejects a stale occupied target before swap", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(),
						source = fixture.spawnFn(U.water, 0),
						target = fixture.spawnFn(U.stone, 1);
					const before = fixture.readCheckpointFn();
					const { result } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						target: {
							kind: "slot",
							location: target.location,
							occupant: {
								itemId: target.id,
								revision: target.revision + 1,
							},
						},
					});
					expect(result).toEqual({
						kind: "reject",
						reason: "stale-target",
						itemId: source.id,
						targetItemId: target.id,
					});
					expect(fixture.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	});
});
