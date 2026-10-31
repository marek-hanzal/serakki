import { constantConditions } from "~test/condition/support/constantConditions";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readCheatItemCatalogFx } from "~/game-cheat/fx/readCheatItemCatalogFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

it("resolves catalog preview Artwork through Material identity and rejects a missing Material", () => {
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		materials: [
			createTestMaterial("surface:base", "art:base"),
		],
		items: {
			water: {
				...constantConditions,
				...studioTestConfig.items.water,
				artwork: {
					materialUid: "surface:base",
					scale: 0.8,
				},
			},
		},
	});
	const catalog = Effect.runSync(
		readCheatItemCatalogFx().pipe(
			Effect.provideService(GameConfigFx, prepareGameConfigFn(config)),
		),
	);
	expect(catalog).toEqual([
		{
			itemUid: "water",
			title: "Water",
			sourceResourceUid: "art:base",
		},
	]);
	const rejected = Effect.runSync(
		readCheatItemCatalogFx().pipe(
			Effect.provideService(
				GameConfigFx,
				prepareGameConfigFn({
					...config,
					materials: [],
				}),
			),
			Effect.result,
		),
	);
	expect(Result.isFailure(rejected)).toBe(true);
	if (Result.isFailure(rejected))
		expect(rejected.failure).toMatchObject({
			_tag: "ArtworkMaterialNotFoundError",
			materialUid: "surface:base",
		});
});
