import { constantConditions } from "~test/condition/support/constantConditions";
import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { encodeGameConfigJsonFn } from "~/game-config/fn/encodeGameConfigJsonFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("roundtrips a prepared catalog through canonical JSON without leaking mutable definitions", () => {
	const source = GameConfigSchema.parse({
		...studioTestConfig,
		items: {
			constructor: {
				...constantConditions,
				...studioTestConfig.items.water,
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
	item.artwork.materialUid = "another-material";
	const placement = serialized.spaces?.[0]?.board[0];
	if (placement === undefined) throw new Error("Missing nested template placement.");
	placement.x = 1;
	expect(config.itemById.get("constructor")?.title).toBe("Water");
	expect(serializeGameConfigFn(config)).toEqual(source);
	expect(Object.values(source.items).find(({ uid }) => uid === "constructor")?.title).toBe(
		"Water",
	);
});

it("encodes exact DTO JSON bytes with numeric catalog ordering, own prototype-looking UIDs and optional undefined", () => {
	for (const optional of [
		{
			$schema: "https://serakki.test/schema.json",
			music: {
				playlist: [
					"theme",
				],
			},
			introduction: 'A quoted "introduction"\nwith Unicode β.',
			keywords: 'river "foam"\nspring',
		},
		{
			$schema: undefined,
			music: undefined,
			introduction: undefined,
			keywords: undefined,
		},
	]) {
		const source = GameConfigSchema.parse({
			...studioTestConfig,
			$schema: optional.$schema,
			music: optional.music,
			meta: {
				...studioTestConfig.meta,
				introduction: optional.introduction,
			},
			items: Object.fromEntries(
				[
					"water",
					"10",
					"constructor",
					"2",
					"toString",
				].map((uid) => [
					uid,
					{
						...studioTestConfig.items.water,
						uid,
						keywords: optional.keywords,
					},
				]),
			),
		});
		const prepared = prepareGameConfigFn(source);
		const entries = [
			...prepared.itemById,
		];
		const config = {
			...prepared,
			itemById: new Map([
				...entries.slice(2),
				...entries.slice(0, 2).reverse(),
			]),
		};
		const before = structuredClone(config);
		const serialized = serializeGameConfigFn(config);
		const encoded = encodeGameConfigJsonFn(config);
		expect(encoded).toBe(JSON.stringify(source));
		expect(encoded).toBe(JSON.stringify(serialized));
		expect(serialized).toEqual(source);
		expect(Object.hasOwn(serialized, "$schema")).toBe(true);
		const order = [
			"2",
			"10",
			"water",
			"constructor",
			"toString",
		];
		expect(Object.keys(serialized.items)).toEqual(order);
		const decoded = GameConfigSchema.parse(JSON.parse(encoded));
		expect(Object.keys(decoded.items)).toEqual(order);
		expect(prepareGameConfigFn(decoded).itemById.get("constructor")?.uid).toBe("constructor");
		expect(config).toEqual(before);
	}
});
