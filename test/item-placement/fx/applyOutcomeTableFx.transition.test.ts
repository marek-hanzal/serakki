import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	PlacementTestUids as U,
	boardLocation,
	configuredDrop,
	configuredOutput,
	placementTestConfig,
} from "~test/item-placement/support/placementTestConfig";
import { placeOutputForTestFx } from "~test/item-placement/support/placeOutputForTestFx";

describe("output placement transition", () => {
	it("places every output identity in its own cell across successive drops", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* spawnItemFx({
					itemUid: U.origin,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});

				const placement = yield* placeOutputForTestFx({
					originItemId: origin.id,
					output: configuredOutput([
						configuredDrop({
							itemUid: U.log,
							placement: "drop",
							quantity: 2,
						}),
						configuredDrop({
							itemUid: U.log,
							placement: "drop",
							quantity: 1,
						}),
					]),
				});
				const runtime = yield* readRuntimeFx();

				return {
					placement,
					space: origin.location.space,
					runtime,
				};
			}).pipe(
				useGameFx({
					config: placementTestConfig,
				}),
			),
		);

		const itemEffects = result.placement.effects.filter((effect) => effect.type === "item");
		expect(itemEffects[0]?.placement.spawn).toHaveLength(2);
		expect(itemEffects[1]?.placement.spawn).toHaveLength(1);
		const logs = result.runtime.items.filter((item) => item.item.uid === U.log);
		expect(logs.map((item) => item.location)).toEqual([
			boardLocation(1, result.space),
			boardLocation(2, result.space),
			boardLocation(3, result.space),
		]);
		expect(new Set(logs.map((item) => item.id)).size).toBe(3);
	});
});
