import { match } from "ts-pattern";
import {
	createFileRoute,
	getRouteApi,
	Outlet,
	useChildMatches,
	useSearch,
} from "@tanstack/react-router";

import { EditorImageSectionHelp } from "~/image-authoring/ui/EditorImageSectionHelp";
import { EditorPngDetail } from "~/resource-authoring/ui/EditorPngDetail";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail")({
	component: () => {
		const { resourceUid } = getRouteApi(
			"/editor/$projectId/images/$resourceUid/detail",
		).useParams();
		const search = useSearch({
			from: "/editor/$projectId/images",
		});
		const section = useChildMatches({
			select: (matches) =>
				match(matches.at(-1)?.routeId)
					.with(
						"/editor/$projectId/images/$resourceUid/detail/usage",
						() => "usage" as const,
					)
					.with(
						"/editor/$projectId/images/$resourceUid/detail/notes",
						() => "notes" as const,
					)
					.with(
						"/editor/$projectId/images/$resourceUid/detail/delete",
						() => "delete" as const,
					)
					.otherwise(() => "overview" as const),
		});
		return (
			<EditorPngDetail
				type="image"
				help={EditorImageSectionHelp[section]}
				contentMode={section === "overview" || section === "notes" ? "viewport" : "scroll"}
				filter={search.filter ?? "all"}
				query={search.query ?? ""}
				resourceUid={resourceUid}
			>
				<Outlet />
			</EditorPngDetail>
		);
	},
});
