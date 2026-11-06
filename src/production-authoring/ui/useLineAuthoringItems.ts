import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";

/** Actual Self and query pickers share the current draft, including unsaved group membership. */
export const useLineAuthoringItems = () => {
	const project = useStudioProject();
	const { selfItem, lineUid, ownerIsSelf } = useLineAuthoring();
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
	const selfSubjects = match({
		selfItem,
		ownerIsSelf,
		lineUid,
	})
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
