// @vitest-environment jsdom
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createRemoteGameSaveStorageFx } from "~/game-persistence/fx/createRemoteGameSaveStorageFx";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";

it.effect(
	"warms returning-game checkpoints before they become due later in the same grant hour",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			for (const [slot, modifiedAtMs] of [
				[
					"5-min",
					0,
				],
				[
					"30-min",
					-900_000,
				],
				[
					"4-hour",
					-13_500_000,
				],
			] as const)
				fixture.objects.set(`game/saves/game/${slot}.serasave`, {
					bytes: Uint8Array.of(9),
					modifiedAtMs,
				});
			const saves = yield* createRemoteGameSaveStorageFx({
				fileSystem: fixture.files,
			});
			yield* saves.writeFx(
				{
					packageId: "game",
				},
				Uint8Array.of(1),
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			expect(fixture.objects.get("game/saves/game/30-min.serasave")?.bytes).toEqual(
				Uint8Array.of(9),
			);
			expect(fixture.objects.get("game/saves/game/4-hour.serasave")?.bytes).toEqual(
				Uint8Array.of(9),
			);
			yield* TestClock.adjust(1_800_000);
			yield* saves.writeFx(
				{
					packageId: "game",
				},
				Uint8Array.of(2, 3),
			);
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(1);
			for (const slot of [
				"current",
				"5-min",
				"30-min",
				"4-hour",
			])
				expect(fixture.objects.get(`game/saves/game/${slot}.serasave`)?.bytes).toEqual(
					Uint8Array.of(2, 3),
				);
		}),
);
