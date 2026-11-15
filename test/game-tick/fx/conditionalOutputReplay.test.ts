import { TemporaryTestUids as U } from "~test/item-schedule/fx/temporaryLifetime.test/createTemporaryLifetimeTestConfig";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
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
			const itemUids = [
				U.temporaryPlain,
				path === "expiry" ? U.temporaryOutput : U.producer,
			];
			const owners = yield* Effect.forEach(itemUids, (itemUid, x) =>
				spawnItemFx({
					itemUid,
					spaceUid: U.home,
					position: {
						x,
						y: 0,
					},
				}),
			);
			if (path !== "expiry")
				yield* startLineFx({
					ownerItemId: owners[1].id,
					productionUid: U.line,
				});
			for (const elapsedMs of steps)
				yield* advanceRuntimeElapsedFx({
					elapsedMs,
				});
			return (yield* readRuntimeFx()).items
				.map((item) => item.item.uid)
				.sort((a, b) => a - b);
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
])("%s outcome conditions see earlier fixed steps regardless of Tick batching", (path) => {
	const split = run(
		path,
		[
			500,
			200,
		],
	);
	expect(split).toContain(U.result);
	expect(
		run(
			path,
			[
				700,
			],
		),
	).toEqual(split);
});

it("a later one-shot Lifetime attempt sees an earlier Lifetime output", () => {
	expect(
		run(
			"expiry",
			[
				700,
			],
			500,
		),
	).toEqual([
		U.blocker,
		U.result,
	]);
});
