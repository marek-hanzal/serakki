import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdArtworkResourceUidDetailIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/artwork/$resourceUid/detail/"
		| "/my/studio/$projectId/artwork/$resourceUid/detail/"
		| "/editor-demo/studio/$projectId/artwork/$resourceUid/detail/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/artwork/$resourceUid/detail/",
						() => "/my/studio/$projectId/artwork/$resourceUid/detail/overview" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/",
						() =>
							"/editor-demo/studio/$projectId/artwork/$resourceUid/detail/overview" as const,
					)
					.otherwise(
						() =>
							"/desktop/studio/$projectId/artwork/$resourceUid/detail/overview" as const,
					),
				params,
				search,
				replace: true,
			});
		},
	});
	return Route;
};
