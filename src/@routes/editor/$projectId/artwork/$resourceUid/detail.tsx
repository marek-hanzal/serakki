import { match } from "ts-pattern";
import {
	createFileRoute,
	Outlet,
	useChildMatches,
	useSearch,
	getRouteApi,
} from "@tanstack/react-router";

import { EditorArtworkSectionHelp } from "~/artwork-authoring/ui/EditorArtworkSectionHelp";
import { EditorArtworkDetail } from "~/artwork-authoring/ui/EditorArtworkDetail";

export const Route = createFileRoute("/editor/$projectId/artwork/$resourceUid/detail")({
	component: () => {
		const { resourceUid } = getRouteApi(
			"/editor/$projectId/artwork/$resourceUid/detail",
		).useParams();
		const search = useSearch({
			from: "/editor/$projectId/artwork",
		});
		const section = useChildMatches({
			select: (matches) =>
				match(matches.at(-1)?.routeId)
					.with(
						"/editor/$projectId/artwork/$resourceUid/detail/usage",
						() => "usage" as const,
					)
					.with(
						"/editor/$projectId/artwork/$resourceUid/detail/notes",
						() => "notes" as const,
					)
					.with(
						"/editor/$projectId/artwork/$resourceUid/detail/delete",
						() => "delete" as const,
					)
					.otherwise(() => "overview" as const),
		});
		return (
			<EditorArtworkDetail
				help={EditorArtworkSectionHelp[section]}
				contentMode={section === "overview" || section === "notes" ? "viewport" : "scroll"}
				filter={search.filter ?? "all"}
				query={search.query ?? ""}
				resourceUid={resourceUid}
			>
				<Outlet />
			</EditorArtworkDetail>
		);
	},
});
