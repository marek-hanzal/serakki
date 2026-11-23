import { createClientOnlyFn } from "@tanstack/react-start";
import { useRouter } from "@tanstack/react-router";
import { match } from "ts-pattern";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import { StudioArtworkManager } from "~studio/artwork-authoring/ui/StudioArtworkManager";
import { useStudioCatalogControls } from "~studio/authoring-shell/ui/useStudioCatalogControls";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { StudioImageManager } from "~studio/image-authoring/ui/StudioImageManager";

export namespace StudioVisualManagerRoute {
	/** Each library route passes its own validated search, so the filter stays exact for its type. */
	export type Props =
		| {
				readonly type: "artwork";
				readonly projectId: string;
				readonly search: {
					readonly filter?: ArtworkCollectionFilterSchema.Type;
					readonly query?: string;
				};
		  }
		| {
				readonly type: "image";
				readonly projectId: string;
				readonly search: {
					readonly filter?: ImageCatalogFilterSchema.Type;
					readonly query?: string;
				};
		  };
}

/** Binds one routed Artwork or Image library search and query draft to its manager screen. */
export const StudioVisualManagerRoute = createClientOnlyFn(
	(props: StudioVisualManagerRoute.Props) => {
		const router = useRouter();
		const query = props.search.query ?? "";
		const routeId =
			props.type === "artwork"
				? "/_app/studio/$projectId/artwork/"
				: "/_app/studio/$projectId/images/";
		const controls = useStudioCatalogControls({
			routeId,
			projectId: props.projectId,
			query,
		});
		const navigation = useStudioCatalogNavigation({
			routeId,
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
			inputQuery: controls.inputQuery,
			onQueryChangeFn: controls.changeQueryFn,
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
