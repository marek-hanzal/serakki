import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";

import { createDraftFn } from "~/item-authoring/fn/createDraftFn";
import { prepareItemForSaveFn } from "~/item-authoring/fn/prepareItemForSaveFn";
import { createFormSchema } from "~/item-authoring/schema/createFormSchema";
import type { FormValues } from "~/item-authoring/schema/FormSchema";
import { createLineFn } from "~/production-authoring/fn/createLineFn";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

it("keeps nested production edits incomplete until canonical Save accepts the completed draft", () => {
	const item = createDraftFn({
		resourceUid: "item-water",
		uid: "draft",
	});
	const rule = structuredClone(DraftDefaults.rules.enable);
	const sets: ProductionDraft.OutcomeTable = structuredClone(DraftDefaults.outcome);
	const line: ProductionDraft.Line = {
		...createLineFn([], "Produce", "", "draft:line"),
		rules: [
			rule,
		],
		outcome: sets,
	};
	const draft: FormValues = {
		...item,
		title: "Draft",
		description: "",
		keywords: "",
		artwork: {
			...item.artwork,
			default: [
				"item-water",
				"",
			],
		},
		lines: [
			line,
		],
	};
	const schema = createFormSchema(
		{
			config: prepareGameConfigFn(editorTestConfig),
		},
		item.uid,
	);
	const empty = schema.safeParse(draft);
	expect(empty.success).toBe(false);
	if (empty.success) throw new Error("An unfinished production draft reached Save.");
	expect(empty.error.issues.map(({ path }) => path)).toEqual(
		expect.arrayContaining([
			[
				"lines",
				0,
				"rules",
				0,
				"when",
				0,
			],
			[
				"lines",
				0,
				"outcome",
				0,
				"roll",
				0,
			],
		]),
	);
	expect(rule.when).toEqual([]);
	expect(sets[0]!.roll).toEqual([]);

	rule.when.push({
		type: "exists",
		query: {
			distance: "far",
			selector: {
				type: "item",
				itemUid: "water",
			},
		},
	});
	const roll: ProductionDraft.Roll = structuredClone(DraftDefaults.rolls.guaranteed);
	sets[0]!.roll.push(roll);
	const missingOutcome = schema.safeParse(draft);
	expect(missingOutcome.success).toBe(false);
	if (missingOutcome.success) throw new Error("A roll without outcomes reached Save.");
	expect(missingOutcome.error.issues.map(({ path }) => path)).toContainEqual([
		"lines",
		0,
		"outcome",
		0,
		"roll",
		0,
		"outcome",
		0,
	]);

	roll.outcome.push({
		type: "space",
		space: 1,
		rules: [],
	});
	const canonical = schema.parse(draft);
	const saved = prepareItemForSaveFn({
		candidate: canonical,
		config: prepareGameConfigFn(editorTestConfig),
	});
	expect(saved.success).toBe(true);
	if (!saved.success) throw new Error("Completed production draft was rejected by Save.");
	expect(saved.item).toEqual(canonical);
	expect(saved.item.lines[0]!.rules).toEqual([
		rule,
	]);
	expect(saved.item.lines[0]!.outcome).toEqual(sets);
	expect(saved.item.artwork.default).toEqual([
		"item-water",
	]);

	// Removing a final nested entry is still a legitimate edit, not canonical saved data.
	roll.outcome.pop();
	expect(schema.safeParse(draft).success).toBe(false);
	expect(saved.item.lines[0]!.outcome![0]!.roll[0]!.outcome).toEqual([
		{
			type: "space",
			space: 1,
			rules: [],
		},
	]);
});
