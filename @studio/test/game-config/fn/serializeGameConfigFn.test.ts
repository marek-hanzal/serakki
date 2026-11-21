import { timeConditions } from "~test/condition/support/timeConditions";
import { expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createRootSource,
	createSimpleItem,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";

const U = {
	water: 101,
} as const;
const { value: syntheticGameConfig } = createRootSource({
	items: {
		[U.water]: createSimpleItem({
			uid: U.water,
			title: "Water",
		}),
	},
	spaces: [
		{
			atmosphereUid: ValidationTestUids.defaultAtmosphere,
			mask: [],
			uid: ValidationTestUids.initialSpace,
			title: "Initial",
			width: 3,
			height: 3,
			board: [
				{
					itemUid: U.water,
					x: 0,
					y: 0,
				},
			],
		},
	],
});

const encodeFn = (config: Parameters<typeof serializeGameConfigFn>[0]) =>
	JSON.stringify(serializeGameConfigFn(config));

it("roundtrips a prepared catalog through canonical JSON without leaking mutable definitions", () => {
	const source = GameConfigSchema.parse({
		...syntheticGameConfig,
		items: {
			999999: {
				...syntheticGameConfig.items[U.water],
				uid: 999999,
			},
		},
	});
	const config = prepareGameConfigFn(source);
	const serialized = serializeGameConfigFn(config);
	expect(serialized).not.toHaveProperty("itemById");
	expect(serialized).toEqual(source);
	const decoded = GameConfigSchema.parse(JSON.parse(JSON.stringify(serialized)));
	const restored = prepareGameConfigFn(decoded);
	expect(restored.itemById.get(999999)).toEqual(config.itemById.get(999999));
	const item = Object.values(serialized.items).find(({ uid }) => uid === 999999);
	if (item === undefined) throw new Error("Missing own serialized definition.");
	item.title = "Modified transport consumer";
	item.artwork.materialUid = 9000;
	const placement = serialized.spaces?.[0]?.board[0];
	if (placement === undefined) throw new Error("Missing nested template placement.");
	placement.x = 1;
	expect(config.itemById.get(999999)?.title).toBe("Water");
	expect(serializeGameConfigFn(config)).toEqual(source);
	expect(Object.values(source.items).find(({ uid }) => uid === 999999)?.title).toBe("Water");
});

it("encodes exact DTO JSON bytes with numeric catalog ordering, numeric UIDs and optional undefined", () => {
	for (const optional of [
		{
			$schema: "https://serakki.test/schema.json",
			music: {
				defaultPlaylistUid: 30001,

				playlists: {
					30001: {
						title: "Start",
						tracks: [
							30004,
						],
					},

					30003: {
						title: "Late",
						tracks: [],
					},
					30002: {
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
			...syntheticGameConfig,
			counters: [],
			$schema: optional.$schema,
			music: optional.music,
			meta: {
				...syntheticGameConfig.meta,
				introduction: optional.introduction,
			},
			items: Object.fromEntries(
				[
					U.water,
					10,
					999999,
					2,
					99,
				].map((uid, index) => [
					uid,
					{
						...syntheticGameConfig.items[U.water],
						...timeConditions({
							daytime: 40000 + index * 4,
							daytimeRuleSet: 40001 + index * 4,
							nighttime: 40002 + index * 4,
							nighttimeRuleSet: 40003 + index * 4,
						}),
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
		const encoded = JSON.stringify(serialized);
		expect(JSON.parse(encoded)).toEqual(JSON.parse(JSON.stringify(source)));
		expect(serialized).toEqual(source);
		expect(Object.hasOwn(serialized, "$schema")).toBe(true);
		const order = [
			"2",
			"10",
			"99",
			String(U.water),
			"999999",
		];
		expect(Object.keys(serialized.items)).toEqual(order);
		if (serialized.music?.playlists !== undefined)
			expect(Object.keys(serialized.music.playlists)).toEqual([
				"30001",
				"30002",
				"30003",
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
		const changed = reordered.itemById.get(999999);
		if (changed === undefined) throw new Error("Missing own Item.");
		const { materialUid, ...artwork } = changed.artwork;
		changed.artwork = {
			materialUid,
			...artwork,
		};
		expect(encodeFn(reordered)).toBe(encoded);
		const decoded = GameConfigSchema.parse(JSON.parse(encoded));
		expect(Object.keys(decoded.items)).toEqual(order);
		expect(prepareGameConfigFn(decoded).itemById.get(999999)?.uid).toBe(999999);
		expect(config).toEqual(before);
	}
});
