import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readMaterialUsagesFn } from "~studio/artwork-material/fn/readMaterialUsagesFn";
import { createClientOnlyFn } from "@tanstack/react-start";
import { BadgeCheck, ImageOff, Layers3, LoaderCircle } from "lucide-react";
import { memo, useCallback, useMemo, useState } from "react";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { MaterialHelp } from "~studio/material-authoring/ui/MaterialHelp";
import { useMaterialCatalogPreviewController } from "~studio/material-authoring/ui/useMaterialCatalogPreviewController";
import { useMaterialThumbnailController } from "~studio/material-authoring/ui/useMaterialThumbnailController";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioCatalogPage } from "~studio/authoring-shell/ui/StudioCatalogPage";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioVirtualCollection } from "~studio/studio-control/ui/StudioVirtualCollection";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ArtworkCardLink } from "~studio/studio-control/ui/ArtworkCardLink";
import { useStudioCatalogSearch } from "~studio/authoring-shell/ui/useStudioCatalogSearch";

const materialFilters = [
	{
		icon: Layers3,
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		icon: ImageOff,
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
] as const;

interface MaterialCardProps extends useMaterialThumbnailController.Props {
	readonly itemCount: number;
}

const MaterialCard = ({ material, rendererState, itemCount }: MaterialCardProps) => {
	const { projectId } = useStudioProject();
	const { canvasRef, phase } = useMaterialThumbnailController({
		material,
		rendererState,
	});
	return (
		<ArtworkCardLink
			data-ui="StudioMaterialCard"
			data-action={`open material ${material.uid}`}
			to="/studio/$projectId/materials/$materialUid/detail"
			params={{
				projectId,
				materialUid: material.uid,
			}}
			label={material.title}
			description={`${material.normal === undefined ? "Flat" : "Normal mapped"} · ${itemCount} ${itemCount === 1 ? "assignment" : "assignments"}`}
			artwork={
				<span
					className="relative grid aspect-square w-66 max-w-full place-items-center overflow-hidden rounded-xl"
					{...readDataUiFn({
						dataUi: "StudioMaterialPreview",
						state: {
							phase,
						},
					})}
				>
					<canvas
						ref={canvasRef}
						className="absolute inset-0 size-full"
						hidden={phase !== "ready"}
					/>
					{phase === "loading" ? (
						<LoaderCircle className="size-8 animate-spin text-subtle" />
					) : null}
					{phase === "failed" ? (
						<span title="Preview unavailable">
							<ImageOff className="size-8 text-subtle" />
						</span>
					) : null}
				</span>
			}
		/>
	);
};

const readMaterialKeyFn = (material: MaterialSchema.Type) => material.uid;

const MaterialGrid = memo(
	({
		materials,
		rendererState,
		itemCounts,
	}: {
		readonly materials: readonly MaterialSchema.Type[];
		readonly rendererState: useMaterialCatalogPreviewController.State;
		readonly itemCounts: ReadonlyMap<IdSchema.Type, number>;
	}) => {
		const renderMaterialFn = useCallback(
			(material: MaterialSchema.Type) => (
				<MaterialCard
					material={material}
					rendererState={rendererState}
					itemCount={itemCounts.get(material.uid) ?? 0}
				/>
			),
			[
				itemCounts,
				rendererState,
			],
		);
		return (
			<StudioVirtualCollection
				items={materials}
				itemKeyFn={readMaterialKeyFn}
				renderItemFn={renderMaterialFn}
				estimatedRowHeight={356}
				gapRem={0.75}
				minColumnWidthRem={19}
			/>
		);
	},
);

/** Projects the canonical Material catalog; search remains a local presentation choice. */
export const StudioMaterials = createClientOnlyFn(() => {
	const project = useStudioProject();
	const preview = useMaterialCatalogPreviewController();
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const itemCounts = useMemo(() => {
		const counts = new Map<IdSchema.Type, number>();
		for (const { materialUid: uid } of readMaterialUsagesFn(project.config)) {
			counts.set(uid, (counts.get(uid) ?? 0) + 1);
		}
		return counts;
	}, [
		project.config,
	]);
	const search = useStudioCatalogSearch(project.config.materials);
	const materials = useMemo(
		() => search.matches.filter(({ uid }) => filter === "all" || !itemCounts.has(uid)),
		[
			search.matches,
			filter,
			itemCounts,
		],
	);
	return (
		<StudioCatalogPage
			dataUi="StudioMaterials"
			title="Materials"
			entity="material"
			icon={Layers3}
			count={project.config.materials.length}
			matchCount={materials.length}
			search={search}
			emptyDescription="Create a material, then assign it to an Item."
			filterEmpty={
				filter === "all"
					? undefined
					: {
							icon: BadgeCheck,
							title: "No unused materials",
							description:
								"Every material is assigned to an Item or Atmosphere background.",
						}
			}
			scrollRestorationId="studio-materials-list"
			back={
				<StudioHistoryBackButton
					to="/studio/$projectId/items/list"
					params={{
						projectId: project.projectId,
					}}
				/>
			}
			create={{
				"data-action": "create material",
				to: "/studio/$projectId/materials/new",
				params: {
					projectId: project.projectId,
				},
			}}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...MaterialHelp} />}>
					<StudioSectionShortcutNavigation
						dataUi="StudioMaterialFilter"
						options={materialFilters}
						value={filter}
						onChangeFn={setFilterFn}
					/>
				</StudioSectionBar>
			}
		>
			<div
				ref={preview.hostRef}
				className="pointer-events-none invisible fixed left-0 top-0 size-66"
				data-ui="StudioMaterialRenderer"
			/>
			<MaterialGrid
				materials={materials}
				rendererState={preview.state}
				itemCounts={itemCounts}
			/>
		</StudioCatalogPage>
	);
});
