import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdImagesResourceUidDetailIndexRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/images/$resourceUid/detail/"
		| "/my/studio/$projectId/images/$resourceUid/detail/"
		| "/editor-demo/studio/$projectId/images/$resourceUid/detail/",
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/images/$resourceUid/detail/",
						() => "/my/studio/$projectId/images/$resourceUid/detail/overview" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/images/$resourceUid/detail/",
						() =>
							"/editor-demo/studio/$projectId/images/$resourceUid/detail/overview" as const,
					)
					.otherwise(
						() =>
							"/desktop/studio/$projectId/images/$resourceUid/detail/overview" as const,
					),
				params,
				search,
				replace: true,
			});
		},
	});
	return Route;
};
