import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi, Outlet, useChildMatches } from "@tanstack/react-router";
import { StudioArtworkSectionHelp } from "~studio/artwork-authoring/ui/StudioArtworkSectionHelp";
import { StudioArtworkDetail } from "~studio/artwork-authoring/ui/StudioArtworkDetail";

const route = getRouteApi("/_app/studio/$projectId/artwork/$resourceUid/detail");

export const StudioProjectIdArtworkResourceUidDetailView = createClientOnlyFn(() => {
	const { resourceUid } = route.useParams();
	const search = route.useSearch();
	const section = useChildMatches({
		select: (matches) =>
			match<string | undefined>(matches.at(-1)?.routeId)
				.returnType<keyof typeof StudioArtworkSectionHelp>()
				.with("/_app/studio/$projectId/artwork/$resourceUid/detail/usage", () => "usage")
				.with("/_app/studio/$projectId/artwork/$resourceUid/detail/delete", () => "delete")
				.otherwise(() => "overview"),
	});
	return (
		<StudioArtworkDetail
			help={StudioArtworkSectionHelp[section]}
			sectionTitle={match(section)
				.with("delete", () => undefined)
				.with("overview", () => "Overview")
				.otherwise((section) => StudioArtworkSectionHelp[section].title)}
			contentMode={section === "usage" ? "scroll" : "viewport"}
			filter={search.filter ?? "all"}
			query={search.query ?? ""}
			resourceUid={resourceUid}
		>
			<Outlet />
		</StudioArtworkDetail>
	);
});
