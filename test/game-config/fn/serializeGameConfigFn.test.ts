import { timeConditions } from "~test/condition/support/timeConditions";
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
				...timeConditions,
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
				defaultPlaylistUid: "start",

				playlists: {
					start: {
						title: "Start",
						tracks: [
							"theme",
						],
					},

					late: {
						title: "Late",
						tracks: [],
					},
					early: {
						title: "Early",
						tracks: [],
					},
				},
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
			counters: [],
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
			groups: [],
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
		expect(JSON.parse(encoded)).toEqual(JSON.parse(JSON.stringify(source)));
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
		if (serialized.music?.playlists !== undefined)
			expect(Object.keys(serialized.music.playlists)).toEqual([
				"start",
				"late",
				"early",
			]);
		const objects: object[] = [
			serialized,
		];
		for (const value of objects) {
			for (const child of Object.values(value))
				if (child !== null && typeof child === "object") objects.push(child);
			if (
				Array.isArray(value) ||
				value === serialized.items ||
				value === serialized.music?.playlists
			)
				continue;
			expect(Object.keys(value)).toEqual(Object.keys(value).sort());
		}
		const reordered = structuredClone(config);
		const { id, ...meta } = reordered.meta;
		reordered.meta = {
			...meta,
			id,
		};
		const material = reordered.materials[0];
		if (material === undefined) throw new Error("Missing Material.");
		const { uid, ...materialFields } = material;
		reordered.materials[0] = {
			...materialFields,
			uid,
		};
		const changed = reordered.itemById.get("constructor");
		if (changed === undefined) throw new Error("Missing own Item.");
		const { materialUid, ...artwork } = changed.artwork;
		changed.artwork = {
			materialUid,
			...artwork,
		};
		expect(encodeGameConfigJsonFn(reordered)).toBe(encoded);
		const decoded = GameConfigSchema.parse(JSON.parse(encoded));
		expect(Object.keys(decoded.items)).toEqual(order);
		expect(prepareGameConfigFn(decoded).itemById.get("constructor")?.uid).toBe("constructor");
		expect(config).toEqual(before);
	}
});
