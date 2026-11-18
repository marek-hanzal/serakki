import { describe, expect, it } from "vitest";
import { match } from "ts-pattern";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { exportPackTranslationsFn } from "~/pack-translation/fn/exportPackTranslationsFn";
import { importPackTranslationsFn } from "~/pack-translation/fn/importPackTranslationsFn";
import { createPackTranslationIndexFn } from "~/pack-translation/fn/createPackTranslationIndexFn";
import { readPackTitleTranslationsFn } from "~/pack-translation/fn/readPackTitleTranslationsFn";
import type { PackTranslationExchangeSchema } from "~/pack-translation/schema/PackTranslationExchangeSchema";

import { createConfigFn, TranslationTestUids } from "./PackTranslationExchange.test/createConfigFn";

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
						itemUid: TranslationTestUids.first,
						field: "title",
					},
					value: "Old title",
					translation: "Stará položka",
				},
				{
					target: {
						type: "item",
						itemUid: TranslationTestUids.removed,
						field: "title",
					},
					value: "Gone",
					translation: "Pryč",
				},
				{
					target: {
						type: "item",
						itemUid: TranslationTestUids.second,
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
				({ target }) =>
					target.type === "item" && target.itemUid === TranslationTestUids.removed,
			),
		).toBe(false);
		expect(
			exported.entries.find(
				({ target }) =>
					target.type === "item" &&
					target.itemUid === TranslationTestUids.first &&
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
							target.itemUid === TranslationTestUids.second &&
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
		expect(index.cs.translateItemFn(TranslationTestUids.first, "title", "Shared")).toBe(
			"Shared",
		);
		expect(index.cs.translateItemFn(TranslationTestUids.second, "description", "second")).toBe(
			"second",
		);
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

	it("keeps equal text in distinct entities separate and Condition hints stable across Line reorder and changes in grouping", () => {
		const canonical = createConfigFn();
		canonical.counters = [
			{
				uid: TranslationTestUids.firstEnergy,
				title: "Energy",
			},
			{
				uid: TranslationTestUids.secondEnergy,
				title: "Energy",
			},
		];
		const first = canonical.items[TranslationTestUids.first];
		const second = canonical.items[TranslationTestUids.second];
		if (first === undefined || second === undefined)
			throw new Error("Missing synthetic Counter owners.");
		first.counters = [
			{
				uid: TranslationTestUids.firstEnergy,
				initial: 2,
				min: 0,
			},
		];
		second.counters = [
			{
				uid: TranslationTestUids.secondEnergy,
				initial: -1,
				max: 10,
			},
		];
		const exported = exportPackTranslationsFn(prepareGameConfigFn(canonical), "cs");
		expect(
			exported.entries.filter(
				({ target }) =>
					target.type === "condition" &&
					target.ownerItemUid === TranslationTestUids.first &&
					target.conditionUid === TranslationTestUids.firstCondition,
			),
		).toHaveLength(2);
		expect(exported.entries).toContainEqual(
			expect.objectContaining({
				target: {
					ownerItemUid: TranslationTestUids.first,
					type: "condition",
					conditionUid: TranslationTestUids.unusedCondition,
					field: "hint",
				},
				value: "Find water",
			}),
		);
		const imported = importPackTranslationsFn(prepareGameConfigFn(canonical), {
			...exported,
			entries: exported.entries.flatMap<
				PackTranslationExchangeSchema.Type["entries"][number]
			>((entry) =>
				match(entry)
					.with(
						{
							target: {
								type: "counter",
							},
						},
						(entry) => [
							{
								...entry,
								translation:
									entry.target.counterUid === TranslationTestUids.firstEnergy
										? "Energie"
										: "Síla",
							},
						],
					)
					.with(
						{
							target: {
								type: "item",
								field: "title",
							},
						},
						(entry) => [
							{
								...entry,
								translation:
									entry.target.itemUid === TranslationTestUids.first
										? "První"
										: "Druhý",
							},
						],
					)
					.with(
						{
							target: {
								type: "line",
								lineUid: TranslationTestUids.firstLine,
								field: "title",
							},
						},
						(entry) => [
							{
								...entry,
								translation: "První recept",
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
						},
						(entry) => [
							{
								...entry,
								translation:
									entry.value === "Find water" ? "Najdi vodu" : "Najdi nástroj",
							},
						],
					)
					.with(
						{
							target: {
								type: "condition",
								ownerItemUid: TranslationTestUids.second,
								conditionUid: TranslationTestUids.secondCondition,
							},
						},
						(entry) => [
							{
								...entry,
								translation: "Druhá voda",
							},
						],
					)
					.otherwise(() => []),
			),
		});
		if (!imported.success) throw new Error(imported.issues.join("\n"));
		const reordered = prepareGameConfigFn({
			...canonical,
			translations: imported.translations,

			items: {
				...canonical.items,
				[TranslationTestUids.first]: {
					...first,
					production:
						first.production === undefined
							? undefined
							: {
									...first.production,
									lines: first.production.lines.toReversed(),
								},
					conditions: first.conditions.map((condition) => ({
						...condition,
						root:
							condition.root.type === "group"
								? {
										...condition.root,
										uid: condition.root.uid + 10000,
										children: condition.root.children.toReversed(),
									}
								: condition.root,
					})),
				},
			},
		});
		const index = createPackTranslationIndexFn(reordered);
		expect(index.cs.translateCounterFn(TranslationTestUids.firstEnergy, "Energy")).toBe(
			"Energie",
		);
		expect(index.cs.translateCounterFn(TranslationTestUids.secondEnergy, "Energy")).toBe(
			"Síla",
		);
		expect(index.cs.translateItemFn(TranslationTestUids.first, "title", "Shared")).toBe(
			"První",
		);
		expect(index.cs.translateItemFn(TranslationTestUids.second, "title", "Shared")).toBe(
			"Druhý",
		);
		expect(index.cs.translateLineFn(TranslationTestUids.firstLine, "title", "Shared")).toBe(
			"První recept",
		);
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
		expect(
			index.cs.translateHintFn(
				TranslationTestUids.second,
				TranslationTestUids.secondCondition,
				"Find water",
			),
		).toBe("Druhá voda");
		expect(
			index.cs.translateHintFn(
				TranslationTestUids.first,
				TranslationTestUids.unusedCondition,
				"Find water",
			),
		).toBe("Find water");
		const reexported = exportPackTranslationsFn(reordered, "cs");
		expect(
			reexported.entries.find(
				({ target, value }) =>
					target.type === "condition" &&
					target.conditionUid === TranslationTestUids.firstCondition &&
					value === "Find water",
			)?.translation,
		).toBe("Najdi vodu");
		const changed = prepareGameConfigFn({
			...serializeGameConfigFn(reordered),
			counters: canonical.counters.map((counter) =>
				counter.uid === TranslationTestUids.firstEnergy
					? {
							...counter,
							title: "Stamina",
						}
					: counter,
			),

			items: {
				...canonical.items,
				[TranslationTestUids.first]: {
					...first,
					title: "Changed",

					conditions: first.conditions.map((condition) => ({
						...condition,
						root:
							condition.root.type === "group"
								? ((ruleSet: typeof condition.root) =>
										condition.uid === TranslationTestUids.firstCondition
											? {
													...ruleSet,
													children: ruleSet.children.map((rule) => ({
														...rule,
														hint: "Changed hint",
													})),
												}
											: ruleSet)(condition.root)
								: condition.root,
					})),
				},
			},
		});
		const changedIndex = createPackTranslationIndexFn(changed);
		expect(changedIndex.cs.translateCounterFn(TranslationTestUids.firstEnergy, "Stamina")).toBe(
			"Stamina",
		);
		expect(changedIndex.cs.translateCounterFn(TranslationTestUids.secondEnergy, "Energy")).toBe(
			"Síla",
		);
		expect(changedIndex.cs.translateItemFn(TranslationTestUids.first, "title", "Changed")).toBe(
			"Changed",
		);
		expect(
			changedIndex.cs.translateHintFn(
				TranslationTestUids.first,
				TranslationTestUids.firstCondition,
				"Changed hint",
			),
		).toBe("Changed hint");
		expect(
			changedIndex.cs.translateHintFn(
				TranslationTestUids.first,
				TranslationTestUids.firstCondition,
				"Find water",
			),
		).toBe("Find water");
		expect(
			changedIndex.cs.translateHintFn(
				TranslationTestUids.second,
				TranslationTestUids.secondCondition,
				"Find water",
			),
		).toBe("Druhá voda");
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
		const hint = exported.entries.find(
			({ target, value }) =>
				target.type === "condition" &&
				target.conditionUid === TranslationTestUids.firstCondition &&
				value === "Find water",
		);
		if (!hint) throw new Error("Missing RuleSet hint slot.");
		const acceptedHint = {
			...hint,
			translation: "Najdi vodu",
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
						...acceptedHint,
						target: {
							ownerItemUid: TranslationTestUids.first,
							type: "condition",
							conditionUid: TranslationTestUids.removed,
							field: "hint",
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
					acceptedHint,
					{
						...acceptedHint,
						translation: "Jiná voda",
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
