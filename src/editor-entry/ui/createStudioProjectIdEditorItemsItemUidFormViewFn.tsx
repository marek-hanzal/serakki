import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, Outlet, useParams } from "@tanstack/react-router";
import { Form } from "~/item-authoring/ui/Form";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";

export const createStudioProjectIdEditorItemsItemUidFormViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/editor/items/$itemUid/form"
			| "/my/studio/$projectId/editor/items/$itemUid/form"
			| "/editor-demo/studio/$projectId/editor/items/$itemUid/form",
	) => {
		return {
			component: () => {
				const { itemUid } = getRouteApi(routeId).useParams();
				const {
					defaultTitle,
					enable,
					create,
					lineUid,
					input,
					rule,
					when,
					merge,
					outcomeSet,
					outcomeRoll,
					outcomeIndex,
					resourceUid,
				} = getRouteApi(routeId).useSearch();
				const params = useParams({
					strict: false,
				});
				const sectionId = readSectionIdFn(params.sectionId, "form");
				return (
					<Form
						defaultTitle={defaultTitle}
						enableCapability={enable}
						create={create}
						inputIndex={input}
						ruleIndex={rule}
						whenIndex={when}
						mergeIndex={merge}
						outcomeSetIndex={outcomeSet}
						outcomeRollIndex={outcomeRoll}
						outcomeIndex={outcomeIndex}
						productionLineUid={lineUid}
						resourceUid={resourceUid}
						sectionId={sectionId}
						uid={itemUid}
					>
						<Outlet />
					</Form>
				);
			},
		};
	},
);
