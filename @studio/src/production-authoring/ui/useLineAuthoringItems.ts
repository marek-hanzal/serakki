import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readItemAuthoringPopulationFn } from "~studio/item-authoring/fn/readItemAuthoringPopulationFn";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { readInteractionSubjectsFn } from "~studio/item-definition/fn/readInteractionSubjectsFn";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";

/** Actual Self and query pickers share the current draft, including unsaved group membership. */
export const useLineAuthoringItems = () => {
	const project = useStudioProject();
	const { value: selfItem } = useFormSession();
	const { interaction } = useLineAuthoring();
	const items = readItemAuthoringPopulationFn(project.config.itemById.values(), selfItem);
	const selfSubjects =
		interaction === undefined
			? [
					selfItem,
				]
			: readInteractionSubjectsFn({
					item: selfItem,
					items,
					interaction: interaction.rule,
					branch: interaction.branch,
				});
	return {
		items,
		selfItem,
		selfSubjects,
	};
};
