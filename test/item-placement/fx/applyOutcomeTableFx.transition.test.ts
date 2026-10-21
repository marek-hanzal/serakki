import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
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
				yield* spawnItemFx({
					id: "runtime:origin",
					itemUid: "origin",
					location: boardLocation(0),
				});

				const placement = yield* placeOutputForTestFx({
					originItemId: "runtime:origin",
					output: configuredOutput([
						configuredDrop({
							itemId: "log",
							placement: "drop",
							quantity: 2,
						}),
						configuredDrop({
							itemId: "log",
							placement: "drop",
							quantity: 1,
						}),
					]),
				});
				const runtime = yield* readRuntimeFx();

				return {
					placement,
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
		const logs = result.runtime.items.filter((item) => item.item.uid === "log");
		expect(logs.map((item) => item.location)).toEqual([
			boardLocation(1),
			boardLocation(2),
			boardLocation(3),
		]);
		expect(new Set(logs.map((item) => item.id)).size).toBe(3);
	});
});
