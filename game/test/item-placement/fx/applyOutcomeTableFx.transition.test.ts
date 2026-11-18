import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createPlacementFixtureFx } from "../support/createPlacementFixtureFx";
import {
	PlacementTestUids as U,
	boardLocation,
	configuredDrop,
} from "../support/placementTestConfig";

describe("C++ output placement transition", () => {
	it("places every output identity in its own cell across successive drops", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createPlacementFixtureFx({
							outcome: [
								configuredDrop({
									itemUid: U.log,
									placement: "drop",
									quantity: 2,
								}),
								configuredDrop({
									itemUid: U.log,
									placement: "drop",
									quantity: 1,
								}),
							],
						}),
						origin = fixture.spawnFn(U.origin, 0);
					const before = fixture.readCheckpointFn();
					expect(fixture.stepFn().outcome.kind).toBe("ok");
					const after = fixture.readCheckpointFn(),
						logs = after.state.items.filter(({ itemUid }) => itemUid === U.log);
					expect(logs.map(({ location }) => location)).toEqual(
						[
							1,
							2,
							3,
						].map((x) => boardLocation(x, origin.location.space)),
					);
					expect(new Set(logs.map(({ id }) => id)).size).toBe(3);
					expect(
						logs.map(({ id, revision }) => [
							id,
							revision,
						]),
					).toEqual([
						[
							before.identityCursor + 1,
							before.identityCursor + 2,
						],
						[
							before.identityCursor + 3,
							before.identityCursor + 4,
						],
						[
							before.identityCursor + 5,
							before.identityCursor + 6,
						],
					]);
					expect(after.identityCursor).toBe(before.identityCursor + 6);
					expect(after.random).toEqual(before.random);
				}),
			),
		);
	});
});
