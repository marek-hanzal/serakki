import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createPackTranslationIndexFn } from "~/pack-translation/fn/createPackTranslationIndexFn";
import { exportPackTranslationsFn } from "~/pack-translation/fn/exportPackTranslationsFn";
import { importPackTranslationsFn } from "~/pack-translation/fn/importPackTranslationsFn";
import { createConfigFn } from "./PackTranslationExchange.test/createConfigFn";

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
					itemUid: "first",
					field: "title",
				},
				value: "Previous",
				translation: "Starý",
			},
			{
				target: {
					type: "line",
					lineUid: "line:first",
					field: "hint",
				},
				value: "Find water",
				translation: "Původní voda",
			},
			{
				target: {
					type: "line",
					lineUid: "line:first",
					field: "hint",
				},
				value: "Find a tool",
				translation: "Najdi nástroj",
			},
			{
				target: {
					type: "item",
					itemUid: "deleted",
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
	const entries = exported.entries.flatMap((entry) => {
		if (
			entry.target.type === "item" &&
			entry.target.itemUid === "first" &&
			entry.target.field === "title"
		)
			return [
				{
					...entry,
					translation: "První",
				},
			];
		if (
			entry.target.type === "line" &&
			entry.target.lineUid === "line:first" &&
			entry.target.field === "hint" &&
			entry.value === "Find water"
		)
			return [
				{
					...entry,
					translation: "Najdi vodu",
				},
			];
		return [];
	});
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
	expect(index.cs.translateItemFn("first", "title", "Shared")).toBe("První");
	expect(index.cs.translateHintFn("line:first", "Find water")).toBe("Najdi vodu");
	expect(index.cs.translateHintFn("line:first", "Find a tool")).toBe("Najdi nástroj");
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
