import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import {
	mergeConfig,
	occupiedLocation,
	removeMergeConfig,
	run,
	sourceLocation,
} from "../support/dropItemFixture";

describe("dropItemFx / merge identity", () => {
	it("commits a matching authored merge and returns exact surviving actor identities", () => {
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
					sourceItemId: source.id,
					sourceRevision: source.revision,
					sourceLocation,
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
			mergeConfig,
		);

		expect(result.outcome).toMatchObject({
			kind: DropItemResultKind.Merge,
			action: "consume",
			effect: "keep",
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
		});
		expect(result.runtime.items).toHaveLength(1);
		expect(result.runtime.items[0]?.id).toBe("runtime:stone");
	});

	it("reports both actor identities as removed when merge consumes and removes them", () => {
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
					sourceItemId: source.id,
					sourceRevision: source.revision,
					sourceLocation,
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
				};
			}),
			removeMergeConfig,
		);

		expect(result.outcome).toMatchObject({
			kind: DropItemResultKind.Merge,
			effect: "remove",
			source: {
				itemId: "runtime:water",
				current: null,
			},
			target: {
				itemId: "runtime:stone",
				current: null,
			},
		});
		expect(result.runtime.items).toEqual([]);
	});
});
