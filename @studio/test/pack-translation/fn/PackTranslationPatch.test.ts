import { expect, it } from "vitest";
import { match } from "ts-pattern";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { createPackTranslationIndexFn } from "~/pack-translation/fn/createPackTranslationIndexFn";
import { exportPackTranslationsFn } from "~studio/pack-translation/fn/exportPackTranslationsFn";
import { importPackTranslationsFn } from "~studio/pack-translation/fn/importPackTranslationsFn";
import type { PackTranslationExchangeSchema } from "~studio/pack-translation/schema/PackTranslationExchangeSchema";
import { createConfigFn, TranslationTestUids } from "./PackTranslationExchange.test/createConfigFn";

it("patches exact slots without discarding peer hints, old source records or another language", () => {
	const canonical = createConfigFn();
	canonical.translations = {
		cs: [
			{
				target: {
					type: "game",
					field: "title",
				},
				value: "Shared",
				translation: "Hra",
			},
			{
				target: {
					type: "item",
					itemUid: TranslationTestUids.first,
					field: "title",
				},
				value: "Previous",
				translation: "Starý",
			},
			{
				target: {
					ownerItemUid: TranslationTestUids.first,
					type: "condition",
					conditionUid: TranslationTestUids.firstCondition,
					field: "hint",
				},
				value: "Find water",
				translation: "Původní voda",
			},
			{
				target: {
					ownerItemUid: TranslationTestUids.first,
					type: "condition",
					conditionUid: TranslationTestUids.firstCondition,
					field: "hint",
				},
				value: "Find a tool",
				translation: "Najdi nástroj",
			},
			{
				target: {
					type: "item",
					itemUid: TranslationTestUids.deleted,
					field: "title",
				},
				value: "Gone",
				translation: "Pryč",
			},
		],
		"zh-Hans": [
			{
				target: {
					type: "game",
					field: "title",
				},
				value: "Shared",
				translation: "游戏",
			},
		],
	};
	const config = prepareGameConfigFn(canonical);
	const before = serializeGameConfigFn(config);
	const exported = exportPackTranslationsFn(config, "cs");
	const entries = exported.entries.flatMap<PackTranslationExchangeSchema.Type["entries"][number]>(
		(entry) =>
			match(entry)
				.with(
					{
						target: {
							type: "item",
							itemUid: TranslationTestUids.first,
							field: "title",
						},
					},
					(entry) => [
						{
							...entry,
							translation: "První",
						},
					],
				)
				.with(
					{
						target: {
							ownerItemUid: TranslationTestUids.first,
							type: "condition",
							conditionUid: TranslationTestUids.firstCondition,
						},
						value: "Find water",
					},
					(entry) => [
						{
							...entry,
							translation: "Najdi vodu",
						},
					],
				)
				.otherwise(() => []),
	);

	const patched = importPackTranslationsFn(
		config,
		{
			...exported,
			entries,
		},
		"patch",
	);
	if (!patched.success) throw new Error(patched.issues.join("\n"));
	expect(patched.translations.cs).toHaveLength(5);
	expect(patched.translations.cs?.some((entry) => entry.value === "Previous")).toBe(false);
	expect(patched.translations.cs).toContainEqual(canonical.translations.cs?.[4]);
	expect(patched.translations["zh-Hans"]).toEqual(canonical.translations["zh-Hans"]);
	const index = createPackTranslationIndexFn(
		prepareGameConfigFn({
			...canonical,
			translations: patched.translations,
		}),
	);
	expect(index.cs.translateGameFn("title", "Shared")).toBe("Hra");
	expect(index.cs.translateItemFn(TranslationTestUids.first, "title", "Shared")).toBe("První");
	expect(
		index.cs.translateHintFn(
			TranslationTestUids.first,
			TranslationTestUids.firstCondition,
			"Find water",
		),
	).toBe("Najdi vodu");
	expect(
		index.cs.translateHintFn(
			TranslationTestUids.first,
			TranslationTestUids.firstCondition,
			"Find a tool",
		),
	).toBe("Najdi nástroj");
	expect(serializeGameConfigFn(config)).toEqual(before);
	const title = exported.entries[0];
	if (!title) throw new Error("Missing title slot.");
	for (const invalid of [
		[],
		[
			...entries,
			{
				...title,
				translation: " \n\t",
			},
		],
	]) {
		expect(
			importPackTranslationsFn(
				config,
				{
					...exported,
					entries: invalid,
				},
				"patch",
			).success,
		).toBe(false);
		expect(serializeGameConfigFn(config)).toEqual(before);
	}
});
