import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readItemAuthoringPopulationFn } from "~/item-authoring/fn/readItemAuthoringPopulationFn";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { readInteractionSubjectsFn } from "~/item-definition/fn/readInteractionSubjectsFn";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

/** Actual Self and query pickers share the current draft, including unsaved group membership. */
export const useLineAuthoringItems = () => {
	const project = useStudioProject();
	const { selfItem, lineUid, ownerIsSelf, interaction } = useLineAuthoring();
	const items = readItemAuthoringPopulationFn(project.config.itemById.values(), selfItem);
	const selfSubjects = match({
		selfItem,
		ownerIsSelf,
		lineUid,
		interaction,
	})
		.with(
			{
				selfItem: P.nonNullable,
				interaction: P.nonNullable,
			},
			({ selfItem, interaction }) =>
				readInteractionSubjectsFn({
					item: selfItem,
					items,
					interaction: interaction.rule,
					branch: interaction.branch,
				}),
		)
		.with(
			{
				selfItem: P.nonNullable,
				ownerIsSelf: true,
			},
			({ selfItem }) => [
				selfItem,
			],
		)
		.with(
			{
				selfItem: P.nonNullable,
				lineUid: P.string,
			},
			({ selfItem, lineUid }) =>
				readItemLineSubjectsFn({
					item: selfItem,
					lineUid,
					items,
				}),
		)
		.otherwise(() => []);
	return {
		items,
		selfItem,
		selfSubjects,
	};
};
