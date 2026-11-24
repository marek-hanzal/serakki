import { createClientOnlyFn } from "@tanstack/react-start";
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import { StudioArtworkManager } from "~studio/artwork-authoring/ui/StudioArtworkManager";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";
import { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { StudioImageManager } from "~studio/image-authoring/ui/StudioImageManager";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";

export namespace StudioVisualManagerRoute {
	export interface Props {
		readonly type: "artwork" | "image";
		readonly projectId: string;
		/** The visual tree's routed filter; an Image library reads only its own values. */
		readonly filter: ArtworkCollectionFilterSchema.Type;
	}
}

/** Binds one Artwork or Image library's routed filter and local search to its manager screen. */
export const StudioVisualManagerRoute = createClientOnlyFn(
	({ type, projectId, filter }: StudioVisualManagerRoute.Props) => {
		const router = useRouter();
		const [inputQuery, setInputQueryFn] = useState("");
		const query = useDebouncedSearchQuery(inputQuery);
		const routeParams = useMemo(
			() => ({
				visualType: type,
			}),
			[
				type,
			],
		);
		const navigation = useStudioCatalogNavigation({
			routeId: "/_app/studio/$projectId/visual/$visualType/",
			projectId,
			routeParams,
		});
		const changeFilterFn = (
			next: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type,
		) =>
			navigation.replaceFn(() =>
				router.buildLocation({
					to: ".",
					search: (current: Record<string, unknown>) => ({
						...current,
						filter: next,
					}),
				}),
			);
		const manager = {
			filterEnabled: navigation.enabled,
			query,
			inputQuery,
			onQueryChangeFn: setInputQueryFn,
		};
		switch (type) {
			case "artwork":
				return (
					<StudioArtworkManager
						{...manager}
						filter={filter}
						onFilterChangeFn={changeFilterFn}
					/>
				);
			case "image":
				return (
					<StudioImageManager
						{...manager}
						filter={ImageCatalogFilterSchema.catch("all").parse(filter)}
						onFilterChangeFn={changeFilterFn}
					/>
				);
			default:
				return type satisfies never;
		}
	},
);
