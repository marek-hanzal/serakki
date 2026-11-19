import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
import { readItemCreationSearchFn } from "~studio/item-authoring/fn/readItemCreationSearchFn";
export const Route = createFileRoute("/studio-demo/studio/$projectId/items/new")({
	validateSearch: readItemCreationSearchFn,
	beforeLoad: async ({ context, params, search, abortController }) => {
		if (typeof window === "undefined") return;
		const uid = await createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)();
		throw redirect({
			to: "/studio-demo/studio/$projectId/items/$itemUid/form/$sectionId",
			params: {
				...params,
				itemUid: uid,
				sectionId: "identity",
			},
			search: {
				...search,
				create: true,
			},
			replace: true,
		});
	},
});
