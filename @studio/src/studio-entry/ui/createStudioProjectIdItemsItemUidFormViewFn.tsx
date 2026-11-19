import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, Outlet, useParams } from "@tanstack/react-router";
import { Form } from "~studio/item-authoring/ui/Form";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";

export const createStudioProjectIdItemsItemUidFormViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/items/$itemUid/form"
			| "/studio-demo/studio/$projectId/items/$itemUid/form"
		>,
	) => {
		return {
			component: () => {
				const { itemUid } = getRouteApi(routeId).useParams();
				const {
					defaultTitle,
					enable,
					create,
					ruleSetUid,
					conditionUid,
					counterUid,
					intervalUid,
					productionUid,
					input,
					rule,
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
						interactionIndex={interaction}
						interactionBranch={interactionBranch}
						outcomeSetIndex={outcomeSet}
						outcomeRollIndex={outcomeRoll}
						outcomeIndex={outcomeIndex}
						ruleSetUid={ruleSetUid}
						conditionUid={conditionUid}
						counterUid={counterUid}
						intervalUid={intervalUid}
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
