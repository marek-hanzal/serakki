import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, Outlet, useParams } from "@tanstack/react-router";
import { Form } from "~/item-authoring/ui/Form";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";

export const createStudioProjectIdItemsItemUidFormViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/items/$itemUid/form"
			| "/my/studio/$projectId/items/$itemUid/form"
			| "/studio-demo/studio/$projectId/items/$itemUid/form",
	) => {
		return {
			component: () => {
				const { itemUid } = getRouteApi(routeId).useParams();
				const {
					defaultTitle,
					enable,
					create,
					lineUid,
					ruleSetUid,
					conditionUid,
					counterUid,
					counterBound,
					reactionUid,
					influenceUid,
					productionUid,
					input,
					rule,
					when,
					interaction,
					interactionBranch,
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
						interactionIndex={interaction}
						interactionBranch={interactionBranch}
						outcomeSetIndex={outcomeSet}
						outcomeRollIndex={outcomeRoll}
						outcomeIndex={outcomeIndex}
						lineUid={lineUid}
						ruleSetUid={ruleSetUid}
						conditionUid={conditionUid}
						counterUid={counterUid}
						counterBound={counterBound}
						reactionUid={reactionUid}
						influenceUid={influenceUid}
						productionUid={productionUid}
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
