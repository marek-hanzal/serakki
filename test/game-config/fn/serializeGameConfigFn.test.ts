import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

it("roundtrips a prepared catalog through canonical JSON without leaking mutable definitions", () => {
	const source = GameConfigSchema.parse({
		...editorTestConfig,
		items: {
			constructor: {
				...editorTestConfig.items.water,
				uid: "constructor",
			},
		},
	});
	const config = prepareGameConfigFn(source);
	const serialized = serializeGameConfigFn(config);
	expect(serialized).not.toHaveProperty("itemById");
	expect(serialized).toEqual(source);
	const decoded = GameConfigSchema.parse(JSON.parse(JSON.stringify(serialized)));
	const restored = prepareGameConfigFn(decoded);
	expect(restored.itemById.get("constructor")).toEqual(config.itemById.get("constructor"));
	const item = Object.values(serialized.items).find(({ uid }) => uid === "constructor");
	if (item === undefined) throw new Error("Missing own serialized definition.");
	item.title = "Modified transport consumer";
	expect(config.itemById.get("constructor")?.title).toBe("Water");
	expect(Object.values(source.items).find(({ uid }) => uid === "constructor")?.title).toBe(
		"Water",
	);
});
