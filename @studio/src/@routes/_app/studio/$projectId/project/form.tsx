import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { IdSchema } from "~/game-value/schema/IdSchema";

interface StudioProjectFormSearch {
	readonly space?: number;
}

export const Route = createFileRoute("/_app/studio/$projectId/project/form")({
	validateSearch: (search): StudioProjectFormSearch => {
		const space = IdSchema.safeParse(search.space).data;
		return {
			...(space !== undefined
				? {
						space,
					}
				: {}),
		};
	},
}).lazy(async () => {
	const { StudioProjectIdProjectFormView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdProjectFormView"
	);
	return createLazyRoute("/_app/studio/$projectId/project/form")(StudioProjectIdProjectFormView);
});
