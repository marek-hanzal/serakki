import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createPackTranslationIndexFn } from "~/pack-translation/fn/createPackTranslationIndexFn";
import {
	createRootSource,
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";

it("keeps translations isolated by identity through Line reorder and rejects changed English sources", () => {
	const canonical = createRootSource({
		counters: [
			{
				uid: 61401,
				title: "Energy",
			},
			{
				uid: 61402,
				title: "Energy",
			},
		],
		items: Object.fromEntries(
			[
				61001,
				61002,
			].map((uid, index) => [
				uid,
				{
					...createSimpleItem({
						uid,
						title: "Shared",
					}),
					production: {
						lines: [
							createLine({
								uid: 61101 + index * 2,
								title: "Shared",
							}),
							createLine({
								uid: 61102 + index * 2,
								title: "Other",
							}),
						],
					},
					conditions: [
						{
							uid: 61201 + index * 2,
							title: "Requirement",
							root: {
								type: "group",
								uid: 61301 + index * 2,
								title: "Requirements",
								operator: "and",
								not: false,
								children: [
									"Find water",
									"Find water",
									"Find a tool",
								].map((hint) => ({
									type: "time",
									min: 600,
									max: 900,
									not: false,
									hint,
								})),
							},
						},
					],
				},
			]),
		),
	}).value;
	canonical.translations = {
		cs: [
			...[
				{
					uid: 61001,
					translation: "První",
				},
				{
					uid: 61002,
					translation: "Druhý",
				},
			].map(({ uid, translation }) => ({
				target: {
					type: "item" as const,
					itemUid: uid,
					field: "title" as const,
				},
				value: "Shared",
				translation,
			})),
			...[
				{
					uid: 61401,
					translation: "Energie",
				},
				{
					uid: 61402,
					translation: "Síla",
				},
			].map(({ uid, translation }) => ({
				target: {
					type: "counter" as const,
					counterUid: uid,
					field: "title" as const,
				},
				value: "Energy",
				translation,
			})),
			{
				target: {
					type: "line",
					lineUid: 61101,
					field: "title",
				},
				value: "Shared",
				translation: "První recept",
			},
			...[
				{
					ownerItemUid: 61001,
					conditionUid: 61201,
					value: "Find water",
					translation: "Najdi vodu",
				},
				{
					ownerItemUid: 61001,
					conditionUid: 61201,
					value: "Find a tool",
					translation: "Najdi nástroj",
				},
				{
					ownerItemUid: 61002,
					conditionUid: 61203,
					value: "Find water",
					translation: "Druhá voda",
				},
			].map(({ ownerItemUid, conditionUid, value, translation }) => ({
				target: {
					type: "condition" as const,
					ownerItemUid,
					conditionUid,
					field: "hint" as const,
				},
				value,
				translation,
			})),
		],
	};
	const first = canonical.items[61001];
	if (first?.production === undefined) throw new Error("Missing synthetic Line owner.");
	first.conditions.push({
		uid: 61202,
		title: "Untranslated requirement",
		root: {
			type: "group",
			uid: 61302,
			title: "Untranslated requirements",
			operator: "and",
			not: false,
			children: [
				{
					type: "time",
					min: 600,
					max: 900,
					not: false,
					hint: "Find water",
				},
			],
		},
	});
	first.production.lines.reverse();
	for (const condition of first.conditions) {
		if (condition.root.type !== "group") throw new Error("Missing synthetic Condition group.");
		condition.root.uid += 10000;
		condition.root.children.reverse();
	}
	const reordered = prepareGameConfigFn(canonical);
	const index = createPackTranslationIndexFn(reordered);
	expect(index.cs.translateCounterFn(61401, "Energy")).toBe("Energie");
	expect(index.cs.translateCounterFn(61402, "Energy")).toBe("Síla");
	expect(index.cs.translateItemFn(61001, "title", "Shared")).toBe("První");
	expect(index.cs.translateItemFn(61002, "title", "Shared")).toBe("Druhý");
	expect(index.cs.translateLineFn(61101, "title", "Shared")).toBe("První recept");
	expect(index.cs.translateHintFn(61001, 61201, "Find water")).toBe("Najdi vodu");
	expect(index.cs.translateHintFn(61001, 61201, "Find a tool")).toBe("Najdi nástroj");
	expect(index.cs.translateHintFn(61002, 61203, "Find water")).toBe("Druhá voda");
	expect(index.cs.translateHintFn(61001, 61202, "Find water")).toBe("Find water");

	const changed = serializeGameConfigFn(reordered);
	const changedFirst = changed.items[61001];
	const changedCounter = changed.counters.find(({ uid }) => uid === 61401);
	if (changedFirst === undefined || changedCounter === undefined)
		throw new Error("Missing synthetic translation owners.");
	changedFirst.title = "Changed";
	changedCounter.title = "Stamina";
	for (const condition of changedFirst.conditions) {
		if (condition.uid !== 61201) continue;
		if (condition.root.type !== "group") throw new Error("Missing synthetic Condition group.");
		for (const rule of condition.root.children) {
			if (rule.type !== "group") rule.hint = "Changed hint";
		}
	}
	const changedIndex = createPackTranslationIndexFn(prepareGameConfigFn(changed));
	expect(changedIndex.cs.translateCounterFn(61401, "Stamina")).toBe("Stamina");
	expect(changedIndex.cs.translateCounterFn(61402, "Energy")).toBe("Síla");
	expect(changedIndex.cs.translateItemFn(61001, "title", "Changed")).toBe("Changed");
	expect(changedIndex.cs.translateHintFn(61001, 61201, "Changed hint")).toBe("Changed hint");
	expect(changedIndex.cs.translateHintFn(61001, 61201, "Find water")).toBe("Find water");
	expect(changedIndex.cs.translateHintFn(61002, 61203, "Find water")).toBe("Druhá voda");
});
