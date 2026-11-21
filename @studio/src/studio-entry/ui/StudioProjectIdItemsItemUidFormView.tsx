import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, Outlet, useParams } from "@tanstack/react-router";
import { Form } from "~studio/item-authoring/ui/Form";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";

const route = getRouteApi("/_app/studio/$projectId/items/$itemUid/form");

export const StudioProjectIdItemsItemUidFormView = createClientOnlyFn(() => {
	const { itemUid } = route.useParams();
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
	} = route.useSearch();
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
});
