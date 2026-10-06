import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";

it.each([
	"duplicate-owner",
	"invalid-address",
	"missing-template",
] as const)("rejects corrupted saved Inventory bindings: %s", (reason) => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	state.items[0]!.inventories = {
		room: 20_000,
	};
	state.templateUidBySpace = {
		20_000: "room",
	};
	// biome-ignore lint/plugin/no-switch: Each corruption case mutates a different fixture owner before the same hydration assertion.
	switch (reason) {
		case "duplicate-owner":
			state.items[1]!.inventories = {
				room: 20_000,
			};
			break;
		case "invalid-address":
			state.items[0]!.inventories = {
				room: 10_000,
			};
			break;
		case "missing-template":
			state.templateUidBySpace = {
				20_000: "absent",
			};
			break;
	}
	const result = Effect.runSync(
		fromStateFx({
			state,
		}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(config)), Effect.result),
	);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result)) {
		expect(result.failure).toMatchObject({
			_tag: "RuntimeInvalidError",
			result: {
				issues: expect.arrayContaining([
					{
						type: "space:inventory",
						itemId: reason === "duplicate-owner" ? "second" : "first",
						space: reason === "invalid-address" ? 10_000 : 20_000,
						reason,
					},
				]),
			},
		});
	}
});
