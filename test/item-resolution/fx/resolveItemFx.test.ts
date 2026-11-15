import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import {
	StudioTestUids as U,
	studioTestConfig,
} from "~test/project-authoring/support/studioTestPayload";

describe("resolveItemFx catalog ownership", () => {
	it.each([
		999991,
		0xffffffff,
	])("keeps missing %s in the typed error channel", async (itemUid) => {
		const error = await Effect.runPromise(
			resolveItemFx({
				itemUid,
			}).pipe(
				Effect.provideService(GameConfigFx, prepareGameConfigFn(studioTestConfig)),
				Effect.flip,
			),
		);
		expect(error).toBeInstanceOf(ItemNotFoundError);
		expect(error.itemUid).toBe(itemUid);
	});

	it("isolates catalogs with the same UID and detaches them from later authoring changes", async () => {
		const source = structuredClone(studioTestConfig);
		const first = prepareGameConfigFn(source);
		source.items[U.water].title = "Another loaded game";
		const second = prepareGameConfigFn(source);
		source.items[U.water].title = "Unsaved later edit";
		const resolve = (config: typeof first) =>
			Effect.runPromise(
				resolveItemFx({
					itemUid: U.water,
				}).pipe(Effect.provideService(GameConfigFx, config)),
			);
		const [one, two, again] = await Promise.all([
			resolve(first),
			resolve(second),
			resolve(first),
		]);
		expect(one.title).toBe("Water");
		expect(two.title).toBe("Another loaded game");
		expect(again).toBe(one);
		expect(one).not.toBe(two);
	});
});
