import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

describe("resolveItemFx catalog ownership", () => {
	it.each([
		"missing",
		"constructor",
		"toString",
		"__proto__",
	])("keeps missing %s in the typed error channel", async (itemUid) => {
		const error = await Effect.runPromise(
			resolveItemFx({
				itemUid,
			}).pipe(
				Effect.provideService(GameConfigFx, prepareGameConfigFn(editorTestConfig)),
				Effect.flip,
			),
		);
		expect(error).toBeInstanceOf(ItemNotFoundError);
		expect(error.itemUid).toBe(itemUid);
	});

	it("isolates catalogs with the same UID and detaches them from later authoring changes", async () => {
		const source = structuredClone(editorTestConfig);
		const first = prepareGameConfigFn(source);
		source.items.water.title = "Another loaded game";
		const second = prepareGameConfigFn(source);
		source.items.water.title = "Unsaved later edit";
		const resolve = (config: typeof first) =>
			Effect.runPromise(
				resolveItemFx({
					itemUid: "water",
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
