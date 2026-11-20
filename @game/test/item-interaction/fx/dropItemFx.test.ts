import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	createDropFixtureFx,
	exactReferenceFn,
	semanticReferenceFn,
} from "../support/dropItemFixture";
import { DropItemTestUids as U, emptyLocation } from "../support/dropItemTestConfig";

it("rejects a stale source before committing an empty-slot move or acquiring a player preview lease", async () => {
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
						revision: source.revision + 1,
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
				const started = fixture.commandFn({
					op: "ui.interaction.start",
					payload: {
						interactionId: 1,
						origin: {
							kind: "tool",
						},
						source: {
							...semanticReferenceFn(source),
							itemUid: U.stone,
						},
					},
				});
				expect(fixture.resultFn(started)).toBe(false);
				expect(fixture.viewFn().interaction).toBeNull();
				expect(fixture.readCheckpointFn()).toEqual(before);
			}),
		),
	);
});
