import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	createMergeTestConfig,
	guaranteedMergeOutput,
} from "~test/item-merge/support/createMergeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const boardFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});

describe("merge settlement", () => {
	it("discards termination work when merge removes items for another reason", () => {
		const config = createMergeTestConfig({
			board: {
				width: 2,
				height: 1,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "consume",
				effect: "remove",
			},
			sourceTerminationOutcome: guaranteedMergeOutput({
				quantity: 3,
			}),
			targetTerminationOutcome: guaranteedMergeOutput({
				quantity: 3,
			}),
		});
		for (const item of [
			config.items.source,
			config.items.target,
		]) {
			item.terminationMode = "loose-kill";
			item.lifetime = {
				durationMs: 100,
				lines: item.lines.map((line) => line.uid),
			};
		}
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "source",
					itemUid: "source",
					location: boardFn(0),
				});
				yield* spawnItemFx({
					id: "target",
					itemUid: "target",
					location: boardFn(1),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 600,
				});
				const active = yield* readRuntimeFx();
				expect(active.jobs).toEqual([]);
				expect(active.jobQueue.map((request) => request.ownerItemId).sort()).toEqual([
					"source",
					"target",
				]);
				const source = active.items.find(({ id }) => id === "source")!;
				const target = active.items.find(({ id }) => id === "target")!;
				yield* mergeItemsFx({
					sourceItemId: source.id,
					sourceRevision: source.revision,
					targetItemId: target.id,
					targetRevision: target.revision,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(runtime.items).toEqual([]);
		expect(runtime.jobs).toEqual([]);
		expect(runtime.jobQueue).toEqual([]);
	});
});
