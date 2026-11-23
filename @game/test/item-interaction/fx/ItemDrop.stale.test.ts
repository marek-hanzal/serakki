import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	createDropFixtureFx,
	emptyLocation,
	exactReferenceFn,
	occupiedLocation,
} from "../support/dropItemFixture";

describe("C++ drop stale and ignored identity", () => {
	it.effect("ignores the same location without revising the item", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(),
				source = fixture.spawnFn(U.source, 0);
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
	);
	it.effect.each([
		"revision",
		"location",
	] as const)("rejects a stale source %s before committing an empty-slot move", (stale) =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(),
				source = fixture.spawnFn(U.source, 0);
			const before = fixture.readCheckpointFn();
			const reference = exactReferenceFn(source);
			const { result } = fixture.dropFn({
				kind: "exact",
				source:
					stale === "revision"
						? {
								...reference,
								revision: source.revision + 1,
							}
						: {
								...reference,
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
	);
	it.effect("rejects a stale occupied target before swap", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(),
				source = fixture.spawnFn(U.source, 0),
				target = fixture.spawnFn(U.target, 1);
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
	);
});
