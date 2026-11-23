import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";

export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/form/$sectionId")({
	beforeLoad: ({ params, search }) => {
		const admitted =
			params.sectionId === "conditions"
				? search.conditionUid !== undefined
				: readSectionIdFn(params.sectionId, "form") === params.sectionId;
		if (admitted) return;
		throw Route.redirect({
			params: {
				...params,
				sectionId: "identity",
			},
			search: true,
			replace: true,
		});
	},
}).lazy(async () => {
	const { FormSectionRoute } = await import("~studio/item-authoring/ui/FormSectionRoute");
	return createLazyRoute("/_app/studio/$projectId/items/$itemUid/form/$sectionId")({
		component: FormSectionRoute,
	});
});
