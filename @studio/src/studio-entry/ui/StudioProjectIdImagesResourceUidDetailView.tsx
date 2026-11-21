import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi, Outlet, useChildMatches } from "@tanstack/react-router";
import { StudioImageSectionHelp } from "~studio/image-authoring/ui/StudioImageSectionHelp";
import { StudioVisualDetail } from "~studio/resource-authoring/ui/StudioVisualDetail";

const route = getRouteApi("/_app/studio/$projectId/images/$resourceUid/detail");

export const StudioProjectIdImagesResourceUidDetailView = createClientOnlyFn(() => {
	const { resourceUid } = route.useParams();
	const search = route.useSearch();
	const section = useChildMatches({
		select: (matches) =>
			match<string | undefined>(matches.at(-1)?.routeId)
				.returnType<keyof typeof StudioImageSectionHelp>()
				.with("/_app/studio/$projectId/images/$resourceUid/detail/usage", () => "usage")
				.with("/_app/studio/$projectId/images/$resourceUid/detail/delete", () => "delete")
				.otherwise(() => "overview"),
	});
	return (
		<StudioVisualDetail
			type="image"
			help={StudioImageSectionHelp[section]}
			sectionTitle={match(section)
				.with("delete", () => undefined)
				.with("overview", () => "Overview")
				.otherwise((section) => StudioImageSectionHelp[section].title)}
			contentMode={section === "usage" ? "scroll" : "viewport"}
			filter={search.filter ?? "all"}
			query={search.query ?? ""}
			resourceUid={resourceUid}
		>
			<Outlet />
		</StudioVisualDetail>
	);
});
