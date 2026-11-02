import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import {
	runCraft,
	spawnCraftFx,
} from "~test/production-job/fx/completeJobTransitionFx.craft.test/fixture";

describe("craft job completion transition", () => {
	it("returns the reservation before a later authored drop after explicit owner removal", () => {
		const runtime = runCraft(
			Effect.gen(function* () {
				const owner = yield* spawnCraftFx({
					itemUid: "craft:reserve",
				});
				const tool = yield* spawnItemFx({
					id: "runtime:tool",
					itemUid: "item:tool",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 1,
							y: 0,
						},
					},
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:craft:reserve",
					}),
					inputIndex: 0,
					sourceItemId: tool.id,
					sourceItemRevision: tool.revision,
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:craft:reserve",
					}),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}),
		);

		expect(runtime.jobs).toEqual([]);
		expect(runtime.items.some((item) => item.item.uid === "craft:reserve")).toBe(false);
		expect(runtime.items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					item: expect.objectContaining({
						uid: "item:product",
					}),
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 1,
							y: 0,
						},
					},
				}),
				expect.objectContaining({
					item: expect.objectContaining({
						uid: "item:tool",
					}),
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
			]),
		);
		expect(
			runtime.items.some(
				(item) => item.location.scope === "job" || item.location.scope === "reserved",
			),
		).toBe(false);
	});

	it("places ordered craft output from the departed owner's origin", () => {
		const runtime = runCraft(
			Effect.gen(function* () {
				const owner = yield* spawnCraftFx({
					itemUid: "craft:ordered-outcome",
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:craft:ordered-outcome",
					}),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}),
		);

		expect(runtime.items.some((item) => item.item.uid === "craft:ordered-outcome")).toBe(false);
		expect(runtime.items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					item: expect.objectContaining({
						uid: "item:bonus",
					}),
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
				expect.objectContaining({
					item: expect.objectContaining({
						uid: "item:result",
					}),
				}),
			]),
		);
	});
});
