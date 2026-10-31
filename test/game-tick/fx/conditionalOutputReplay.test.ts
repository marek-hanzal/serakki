import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createConfig, type OutputPath } from "./conditionalOutputReplay.test/fixture";

const run = (path: OutputPath, steps: readonly number[], markerDuration = 400) => {
	const config = createConfig(path, markerDuration);
	return Effect.runSync(
		Effect.gen(function* () {
			const diagnostics = yield* validateGameConfigFx({
				config,
				provenance: {
					items: {},
				},
			});
			expect(diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
			const itemIds = [
				"temporaryPlain",
				path === "expiry" ? "temporaryOutput" : "producer",
			];
			if (path === "immediate-depletion") itemIds.push("payer");
			for (const [x, itemId] of itemIds.entries()) {
				yield* spawnItemFx({
					id: `runtime:${x}`,
					itemUid: itemId,

					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x,
							y: 0,
						},
					},
				});
			}
			if (path !== "expiry")
				yield* startLineFx({
					ownerItemId: "runtime:1",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:producer:temporary",
					}),
				});
			if (path === "immediate-depletion")
				yield* enqueueLineFx({
					ownerItemId: "runtime:1",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "spend",
					}),
				});
			for (const elapsedMs of steps)
				yield* runTickRuntimeByFx({
					elapsedMs,
				});
			return (yield* readRuntimeFx()).items.map((item) => item.item.uid).sort();
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
};

it.each<OutputPath>([
	"expiry",
	"line",
	"deferred-depletion",
	"immediate-depletion",
])("%s outcome conditions see earlier fixed steps regardless of Tick batching", (path) => {
	const split = run(
		path,
		[
			500,
			200,
		],
	);
	expect(split).toContain("result");
	expect(
		run(
			path,
			[
				700,
			],
		),
	).toEqual(split);
});

it("later expiry completion sees an earlier lifetime job outcome", () => {
	expect(
		run(
			"expiry",
			[
				700,
			],
			500,
		),
	).toEqual([
		"blocker",
		"result",
	]);
});
