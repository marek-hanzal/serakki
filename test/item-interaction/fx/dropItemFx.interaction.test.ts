import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import {
	interactionConfig,
	occupiedLocation,
	run,
	sourceLocation,
} from "../support/dropItemFixture";

describe("dropItemFx / interaction identity", () => {
	it("commits a matching authored interaction and returns exact surviving actor identities", () => {
		const result = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "runtime:water",
					itemUid: "water",
					location: sourceLocation,
				});
				const target = yield* spawnItemFx({
					id: "runtime:stone",
					itemUid: "stone",
					location: occupiedLocation,
				});
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: sourceLocation,
					},
					target: {
						kind: "slot",
						location: occupiedLocation,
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
				itemId: "runtime:water",
				previousRevision: result.source.revision,
				previousLocation: sourceLocation,
				current: null,
			},
			target: {
				itemId: "runtime:stone",
				previousRevision: result.target.revision,
				previousLocation: occupiedLocation,
				current: {
					itemId: "runtime:stone",
					itemUid: "stone",
					location: occupiedLocation,
				},
			},
			on: "apply" as const,
			interactionUid: interactionConfig.items.water.interactions![0].uid,
		});
		expect(result.runtime.items).toHaveLength(1);
		expect(result.runtime.items[0]?.id).toBe("runtime:stone");
	});
});
