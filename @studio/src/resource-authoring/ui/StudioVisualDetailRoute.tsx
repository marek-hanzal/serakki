import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { Outlet, useChildMatches, useParams, useSearch } from "@tanstack/react-router";
import { StudioArtworkSectionHelp } from "~studio/artwork-authoring/ui/StudioArtworkSectionHelp";
import { StudioArtworkDetail } from "~studio/artwork-authoring/ui/StudioArtworkDetail";
import { StudioImageSectionHelp } from "~studio/image-authoring/ui/StudioImageSectionHelp";
import { StudioVisualDetail } from "~studio/resource-authoring/ui/StudioVisualDetail";

/** Binds one routed Artwork or Image detail visit to its section help and content mode. */
export const StudioVisualDetailRoute = createClientOnlyFn(
	({ type }: { readonly type: "artwork" | "image" }) => {
		const routeId =
			type === "artwork"
				? "/_app/studio/$projectId/artwork/$resourceUid/detail"
				: "/_app/studio/$projectId/images/$resourceUid/detail";
		const { resourceUid } = useParams({
			from: routeId,
		});
		const search = useSearch({
			from: routeId,
		});
		const section = useChildMatches({
			select: (matches) =>
				match<string | undefined>(matches.at(-1)?.routeId)
					.returnType<"overview" | "usage" | "delete">()
					.with(
						"/_app/studio/$projectId/artwork/$resourceUid/detail/usage",
						"/_app/studio/$projectId/images/$resourceUid/detail/usage",
						() => "usage",
					)
					.with(
						"/_app/studio/$projectId/artwork/$resourceUid/detail/delete",
						"/_app/studio/$projectId/images/$resourceUid/detail/delete",
						() => "delete",
					)
					.otherwise(() => "overview"),
		});
		const help = (type === "artwork" ? StudioArtworkSectionHelp : StudioImageSectionHelp)[
			section
		];
		const detail = {
			help,
			sectionTitle: match(section)
				.with("delete", () => undefined)
				.with("overview", () => "Overview")
				.with("usage", () => help.title)
				.exhaustive(),
			contentMode: section === "usage" ? "scroll" : "viewport",
			filter: search.filter ?? "all",
			query: search.query ?? "",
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
	},
);
