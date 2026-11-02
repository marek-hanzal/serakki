import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

/** Actual Self and query pickers share the current draft, including unsaved group membership. */
export const useLineAuthoringItems = () => {
	const project = useStudioProject();
	const { selfItem, lineUid } = useLineAuthoring();
	const definitions = [
		...project.config.itemById.values(),
	]
		.filter(({ uid }) => uid !== selfItem?.uid)
		.map((item) => {
			const groups = selfItem?.groupMembershipChanges?.[item.uid];
			return groups === undefined
				? item
				: {
						...item,
						groups: [
							...groups,
						],
					};
		});
	const items =
		selfItem === undefined
			? definitions
			: [
					...definitions,
					selfItem,
				];
	const selfSubjects =
		selfItem === undefined || lineUid === undefined
			? []
			: readItemLineSubjectsFn({
					item: selfItem,
					lineUid,
					items,
				});
	return {
		items,
		selfItem,
		selfSubjects,
	};
};
