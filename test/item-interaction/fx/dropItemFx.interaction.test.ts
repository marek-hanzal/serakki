import { DropItemTestUids as U } from "../support/dropItemFixture";
import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { interactionConfig, occupiedLocation, run } from "../support/dropItemFixture";

describe("dropItemFx / interaction identity", () => {
	it("commits a matching authored interaction and returns exact surviving actor identities", () => {
		const result = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.stone,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					target: {
						kind: "slot",
						location: occupiedLocation(source.location.space),
						occupant: {
							itemId: target.id,
							revision: target.revision,
						},
					},
				});
				return {
					outcome,
					runtime: yield* readRuntimeFx(),
					source,
					target,
				};
			}),
			interactionConfig,
		);

		expect(result.outcome).toMatchObject({
			kind: DropItemResultKind.Interaction,
			source: {
				itemId: result.source.id,
				previousRevision: result.source.revision,
				previousLocation: result.source.location,
				current: null,
			},
			target: {
				itemId: result.target.id,
				previousRevision: result.target.revision,
				previousLocation: result.target.location,
				current: {
					itemId: result.target.id,
					itemUid: U.stone,
					location: occupiedLocation(result.source.location.space),
				},
			},
			on: "apply" as const,
			interactionUid: interactionConfig.items[U.water].interactions![0].uid,
		});
		expect(result.runtime.items).toHaveLength(1);
		expect(result.runtime.items[0]?.id).toBe(result.target.id);
	});
});
