import { match } from "ts-pattern";

import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeProjection } from "~/outcome/type/OutcomeProjection";

type ItemTitles = ReadonlyMap<
	string,
	{
		readonly title: string;
	}
>;

const projectOutcomeFn = (
	outcome: OutcomeSchema.Type,
	items: ItemTitles,
	templates: readonly TemplateSchema.Type[] = [],
):
	| OutcomeProjection.AuthoredItem
	| OutcomeProjection.Move
	| OutcomeProjection.Space
	| OutcomeProjection.Template =>
	match(outcome)
		.returnType<
			| OutcomeProjection.AuthoredItem
			| OutcomeProjection.Move
			| OutcomeProjection.Space
			| OutcomeProjection.Template
		>()
		.with(
			{
				type: "move",
			},
			(outcome) => ({
				type: "move",
				distance: outcome.distance,
				rules: outcome.rules,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "template",
			},
			(outcome) => ({
				type: "template",
				templateUid: outcome.templateUid,
				...(outcome.space === undefined
					? {}
					: {
							space: outcome.space,
						}),
				title: templates.find((template) => template.uid === outcome.templateUid)?.title,
				rules: outcome.rules,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "space",
			},
			({ space, rules }) => ({
				type: "space",
				space,
				...(typeof space === "object"
					? {
							templateTitle: templates.find(
								(template) => template.uid === space.templateUid,
							)?.title,
						}
					: {}),
				rules,
				activeRuleHints: [],
			}),
		)
		.with(
			{
				type: "item",
			},
			(outcome) => ({
				type: "item",
				activeRuleHints: [],
				itemUid: outcome.itemUid,
				placement: outcome.placement,
				...(outcome.space === undefined
					? {}
					: {
							space: outcome.space,
						}),
				quantity: outcome.quantity,
				...(outcome.position === undefined
					? {}
					: {
							position: outcome.position,
						}),
				rules: outcome.rules,
				title: items.get(outcome.itemUid)?.title ?? outcome.itemUid,
			}),
		)
		.exhaustive();

/** Projects canonical authored table into the shared visible table structure. */
export const projectAuthoredOutcomeFn = (
	table: OutcomeTableSchema.Type | undefined,
	items: ItemTitles,
	templates: readonly TemplateSchema.Type[] = [],
): readonly OutcomeProjection.Set<OutcomeProjection.AuthoredItem>[] =>
	table?.map((set) => ({
		activeRuleHints: [],
		rules: set.rules,
		roll: set.roll.map((roll): OutcomeProjection.Roll<OutcomeProjection.AuthoredItem> => {
			const outcome = roll.outcome.map((outcome) =>
				projectOutcomeFn(outcome, items, templates),
			);
			return match(roll)
				.returnType<OutcomeProjection.Roll<OutcomeProjection.AuthoredItem>>()
				.with(
					{
						type: "guaranteed",
					},
					() => ({
						outcome,
						kind: "guaranteed",
					}),
				)
				.with(
					{
						type: "chance",
					},
					(roll) => ({
						chance: roll.chance,
						outcome,
						kind: "chance",
					}),
				)
				.exhaustive();
		}),
		weight: set.weight,
	})) ?? [];
