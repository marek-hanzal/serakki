import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { getRouteApi, Outlet, useMatch } from "@tanstack/react-router";
import { StudioArtworkSectionHelp } from "~studio/artwork-authoring/ui/StudioArtworkSectionHelp";
import { StudioArtworkDetail } from "~studio/artwork-authoring/ui/StudioArtworkDetail";
import { StudioImageSectionHelp } from "~studio/image-authoring/ui/StudioImageSectionHelp";
import { StudioVisualDetail } from "~studio/resource-authoring/ui/StudioVisualDetail";

const route = getRouteApi("/_app/studio/$projectId/visual/$visualType/$resourceUid/detail");

/** Binds one routed Artwork or Image detail visit to its section help and content mode. */
export const StudioVisualDetailRoute = createClientOnlyFn(() => {
	const { visualType: type, resourceUid } = route.useParams();
	const search = route.useSearch();
	const section =
		useMatch({
			from: "/_app/studio/$projectId/visual/$visualType/$resourceUid/detail/$sectionId",
			shouldThrow: false,
			select: (sectionMatch) => sectionMatch.params.sectionId,
		}) ?? "overview";
	const help = (type === "artwork" ? StudioArtworkSectionHelp : StudioImageSectionHelp)[section];
	const detail = {
		help,
		sectionTitle: match(section)
			.with("delete", () => undefined)
			.with("overview", () => "Overview")
			.with("usage", () => help.title)
			.exhaustive(),
		contentMode: section === "usage" ? "scroll" : "viewport",
		filter: search.filter ?? "all",
		resourceUid,
	} satisfies Omit<StudioVisualDetail.Props, "type" | "extraActions">;
	if (type === "artwork")
		return (
			<StudioArtworkDetail {...detail}>
				<Outlet />
			</StudioArtworkDetail>
		);
	return (
		<StudioVisualDetail
			{...detail}
			type={type}
		>
			<Outlet />
		</StudioVisualDetail>
	);
});
