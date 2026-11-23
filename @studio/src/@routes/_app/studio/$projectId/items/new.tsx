import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
export const Route = createFileRoute("/_app/studio/$projectId/items/new")({
	validateSearch: (
		search,
	): {
		readonly defaultTitle?: string;
		readonly resourceUid?: number;
	} => ({
		defaultTitle: typeof search.defaultTitle === "string" ? search.defaultTitle : undefined,
		resourceUid: IdSchema.safeParse(search.resourceUid).data,
	}),
	beforeLoad: async ({ context, params, search, abortController }) => {
		if (typeof window === "undefined") return;
		const uid = await createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(createStudioUidFx(params.projectId), {
				signal: abortController.signal,
			}),
		)();
		throw redirect({
			to: "/studio/$projectId/items/$itemUid/form/$sectionId",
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
