import { describe, expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { exportPackTranslationsFn } from "~/pack-translation/fn/exportPackTranslationsFn";
import { importPackTranslationsFn } from "~/pack-translation/fn/importPackTranslationsFn";
import { createPackTranslationIndexFn } from "~/pack-translation/fn/createPackTranslationIndexFn";
import { readPackTitleTranslationsFn } from "~/pack-translation/fn/readPackTitleTranslationsFn";

import { createConfigFn } from "./PackTranslationExchange.test/createConfigFn";

describe("Serapack translation exchange", () => {
	it("exports live source only and replaces one complete language while pruning empty, stale and dead entries", () => {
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
						type: "game",
						field: "title",
					},
					value: "Previous game title",
					translation: "Starý název",
				},
				{
					target: {
						type: "item",
						itemUid: "first",
						field: "title",
					},
					value: "Old title",
					translation: "Stará položka",
				},
				{
					target: {
						type: "item",
						itemUid: "removed",
						field: "title",
					},
					value: "Gone",
					translation: "Pryč",
				},
				{
					target: {
						type: "item",
						itemUid: "second",
						field: "description",
					},
					value: "second",
					translation: "Popis",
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
		expect(
			exported.entries.some(
				({ target }) => target.type === "item" && target.itemUid === "removed",
			),
		).toBe(false);
		expect(
			exported.entries.find(
				({ target }) =>
					target.type === "item" &&
					target.itemUid === "first" &&
					target.field === "title",
			)?.translation,
		).toBe("");
		const introduction = exported.entries.find(
			({ target }) => target.type === "game" && target.field === "introduction",
		);
		expect(introduction?.value).toBe(canonical.meta.introduction);
		const imported = importPackTranslationsFn(config, {
			...exported,
			entries: exported.entries
				.filter(
					({ target }) =>
						!(
							target.type === "item" &&
							target.itemUid === "second" &&
							target.field === "description"
						),
				)
				.map((entry) =>
					entry.target.type === "game" && entry.target.field === "introduction"
						? {
								...entry,
								translation: "# Vítej\n\nPřesný **Markdown**.\n",
							}
						: entry,
				),
		});
		if (!imported.success) throw new Error(imported.issues.join("\n"));
		expect(imported.translations.cs).toHaveLength(2);
		expect(imported.translations["zh-Hans"]).toEqual(canonical.translations["zh-Hans"]);
		expect(imported.translations.cs?.some((entry) => "ref" in entry)).toBe(false);
		const index = createPackTranslationIndexFn(
			prepareGameConfigFn({
				...canonical,
				translations: imported.translations,
			}),
		);
		expect(index.cs.translateGameFn("title", "Shared")).toBe("Hra");
		expect(index.cs.translateGameFn("introduction", canonical.meta.introduction ?? "")).toBe(
			"# Vítej\n\nPřesný **Markdown**.\n",
		);
		expect(index.cs.translateItemFn("first", "title", "Shared")).toBe("Shared");
		expect(index.cs.translateItemFn("second", "description", "second")).toBe("second");
		expect(index["zh-Hans"].translateGameFn("title", "Shared")).toBe("游戏");
		expect(
			readPackTitleTranslationsFn({
				...config,
				translations: imported.translations,
			}),
		).toEqual({
			cs: "Hra",
			"zh-Hans": "游戏",
		});
		expect(serializeGameConfigFn(config)).toEqual(before);
	});

	it("keeps equal text in distinct entities separate and Line hints stable across Line and rule reorder", () => {
		const canonical = createConfigFn();
		const exported = exportPackTranslationsFn(prepareGameConfigFn(canonical), "cs");
		expect(
			exported.entries.filter(
				({ target }) =>
					target.type === "line" &&
					target.lineUid === "line:first" &&
					target.field === "hint",
			),
		).toHaveLength(2);
		const imported = importPackTranslationsFn(prepareGameConfigFn(canonical), {
			...exported,
			entries: exported.entries.flatMap((entry) => {
				if (entry.target.type === "item" && entry.target.field === "title")
					return [
						{
							...entry,
							translation: entry.target.itemUid === "first" ? "První" : "Druhý",
						},
					];
				if (entry.target.type === "line" && entry.target.field === "hint")
					return [
						{
							...entry,
							translation:
								entry.value === "Find water" ? "Najdi vodu" : "Najdi nástroj",
						},
					];
				return [];
			}),
		});
		if (!imported.success) throw new Error(imported.issues.join("\n"));
		const first = canonical.items.first;
		if (!first) throw new Error("Missing synthetic owner.");
		const reordered = prepareGameConfigFn({
			...canonical,
			translations: imported.translations,
			items: {
				...canonical.items,
				first: {
					...first,
					lines: first.lines.toReversed().map((line) => ({
						...line,
						rules: line.rules.toReversed(),
					})),
				},
			},
		});
		const index = createPackTranslationIndexFn(reordered);
		expect(index.cs.translateItemFn("first", "title", "Shared")).toBe("První");
		expect(index.cs.translateItemFn("second", "title", "Shared")).toBe("Druhý");
		expect(index.cs.translateHintFn("line:first", "Find water")).toBe("Najdi vodu");
		expect(index.cs.translateHintFn("line:first", "Find a tool")).toBe("Najdi nástroj");
		expect(index.cs.translateHintFn("line:second", "Find water")).toBe("Find water");
		const reexported = exportPackTranslationsFn(reordered, "cs");
		expect(reexported.entries.find(({ value }) => value === "Find water")?.translation).toBe(
			"Najdi vodu",
		);
		const changed = prepareGameConfigFn({
			...serializeGameConfigFn(reordered),
			items: {
				...canonical.items,
				first: {
					...first,
					title: "Changed",
					lines: first.lines.map((line) => ({
						...line,
						rules: line.rules.map((rule) => ({
							...rule,
							hint: "Changed hint",
						})),
					})),
				},
			},
		});
		expect(
			createPackTranslationIndexFn(changed).cs.translateItemFn("first", "title", "Changed"),
		).toBe("Changed");
		expect(
			createPackTranslationIndexFn(changed).cs.translateHintFn("line:first", "Changed hint"),
		).toBe("Changed hint");
	});

	it("rejects wrong-project, removed-target, stale-source and duplicate-slot files atomically", () => {
		const config = prepareGameConfigFn(createConfigFn());
		const before = serializeGameConfigFn(config);
		const exported = exportPackTranslationsFn(config, "cs");
		const title = exported.entries.find(
			({ target }) => target.type === "game" && target.field === "title",
		);
		if (!title) throw new Error("Missing game title slot.");
		const accepted = {
			...title,
			translation: "Hra",
		};
		for (const exchange of [
			{
				...exported,
				projectId: "another-pack",
				entries: [
					accepted,
				],
			},
			{
				...exported,
				entries: [
					accepted,
					{
						...accepted,
						target: {
							type: "item",
							itemUid: "removed",
							field: "title",
						},
					},
				],
			},
			{
				...exported,
				entries: [
					{
						...accepted,
						value: "Previous title",
					},
				],
			},
			{
				...exported,
				entries: [
					accepted,
					{
						...accepted,
						translation: "Jiná hra",
					},
				],
			},
		]) {
			for (const mode of [
				"replace",
				"patch",
			] as const) {
				const result = importPackTranslationsFn(config, exchange, mode);
				expect(result.success).toBe(false);
				expect("translations" in result).toBe(false);
				expect(serializeGameConfigFn(config)).toEqual(before);
			}
		}
	});
});
