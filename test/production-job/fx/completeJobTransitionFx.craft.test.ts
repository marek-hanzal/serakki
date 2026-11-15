import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { CraftTestUids as U } from "./completeJobTransitionFx.craft.test/config";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import {
	runCraft,
	spawnCraftFx,
} from "~test/production-job/fx/completeJobTransitionFx.craft.test/fixture";

describe("craft job completion transition", () => {
	it("preserves the Board tool while later authored output uses the removed owner's cell", () => {
		const runtime = runCraft(
			Effect.gen(function* () {
				const owner = yield* spawnCraftFx({
					itemUid: U.toolCraft,
				});
				yield* spawnItemFx({
					itemUid: U.tool,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.toolLine,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}),
		);

		expect(runtime.jobs).toEqual([]);
		expect(runtime.items.some((item) => item.item.uid === U.toolCraft)).toBe(false);
		expect(runtime.items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					item: expect.objectContaining({
						uid: U.product,
					}),
					location: {
						space: readSpaceInstanceIdFn({
							spaces: runtime.spaces,
							spaceUid: U.home,
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
				expect.objectContaining({
					item: expect.objectContaining({
						uid: U.tool,
					}),
					location: {
						space: readSpaceInstanceIdFn({
							spaces: runtime.spaces,
							spaceUid: U.home,
						}),
						position: {
							x: 1,
							y: 0,
						},
					},
				}),
			]),
		);
	});

	it("places ordered craft output from the departed owner's origin", () => {
		const runtime = runCraft(
			Effect.gen(function* () {
				const owner = yield* spawnCraftFx({
					itemUid: U.ordered,
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.orderedLine,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}),
		);

		expect(runtime.items.some((item) => item.item.uid === U.ordered)).toBe(false);
		expect(runtime.items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					item: expect.objectContaining({
						uid: U.bonus,
					}),
					location: {
						space: readSpaceInstanceIdFn({
							spaces: runtime.spaces,
							spaceUid: U.home,
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
				expect.objectContaining({
					item: expect.objectContaining({
						uid: U.result,
					}),
				}),
			]),
		);
	});
});
