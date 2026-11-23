import { createClientOnlyFn } from "@tanstack/react-start";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { match } from "ts-pattern";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import { StudioArtworkManager } from "~studio/artwork-authoring/ui/StudioArtworkManager";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { StudioImageManager } from "~studio/image-authoring/ui/StudioImageManager";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";

export namespace StudioVisualManagerRoute {
	/** Each library route passes its own validated search, so the filter stays exact for its type. */
	export type Props =
		| {
				readonly type: "artwork";
				readonly projectId: string;
				readonly search: {
					readonly filter?: ArtworkCollectionFilterSchema.Type;
				};
		  }
		| {
				readonly type: "image";
				readonly projectId: string;
				readonly search: {
					readonly filter?: ImageCatalogFilterSchema.Type;
				};
		  };
}

/** Binds one Artwork or Image library's routed filter and local search to its manager screen. */
export const StudioVisualManagerRoute = createClientOnlyFn(
	(props: StudioVisualManagerRoute.Props) => {
		const router = useRouter();
		const [inputQuery, setInputQueryFn] = useState("");
		const query = useDebouncedSearchQuery(inputQuery);
		const navigation = useStudioCatalogNavigation({
			routeId:
				props.type === "artwork"
					? "/_app/studio/$projectId/artwork/"
					: "/_app/studio/$projectId/images/",
			projectId: props.projectId,
		});
		const changeFilterFn = (
			filter: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type,
		) =>
			navigation.replaceFn(() =>
				router.buildLocation({
					to: ".",
					search: (current: Record<string, unknown>) => ({
						...current,
						filter,
					}),
				}),
			);
		const manager = {
			filterEnabled: navigation.enabled,
			query,
			inputQuery,
			onQueryChangeFn: setInputQueryFn,
		};
		return match(props)
			.with(
				{
					type: "artwork",
				},
				({ search }) => (
					<StudioArtworkManager
						{...manager}
						filter={search.filter ?? "all"}
						onFilterChangeFn={changeFilterFn}
					/>
				),
			)
			.with(
				{
					type: "image",
				},
				({ search }) => (
					<StudioImageManager
						{...manager}
						filter={search.filter ?? "all"}
						onFilterChangeFn={changeFilterFn}
					/>
				),
			)
			.exhaustive();
	},
);
