// long-file: 282 lines; one Material catalogue: search, usage filter and the virtual card grid share the catalogue's preview renderer and usage counts.
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";
import { createClientOnlyFn } from "@tanstack/react-start";
import { BadgeCheck, ImageOff, Layers3, LoaderCircle, Plus, SearchX } from "lucide-react";
import { memo, useCallback, useMemo, useState } from "react";
import { match } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { MaterialHelp } from "~studio/material-authoring/ui/MaterialHelp";
import { useMaterialCatalogPreviewController } from "~studio/material-authoring/ui/useMaterialCatalogPreviewController";
import { useMaterialThumbnailController } from "~studio/material-authoring/ui/useMaterialThumbnailController";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { StudioVirtualCollection } from "~studio/studio-control/ui/StudioVirtualCollection";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ArtworkCardLink } from "~studio/studio-control/ui/ArtworkCardLink";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { Status } from "~/primitive/ui/Status";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";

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
	const studioEntry = useStudioEntry();
	const { canvasRef, phase } = useMaterialThumbnailController({
		material,
		rendererState,
	});
	return (
		<ArtworkCardLink
			data-ui="StudioMaterialCard"
			data-action={`open material ${material.uid}`}
			from={studioEntry}
			to="./materials/$materialUid/detail"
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
	const studioEntry = useStudioEntry();
	const preview = useMaterialCatalogPreviewController();
	const [query, setQueryFn] = useState("");
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const search = useDebouncedSearchQuery(query).trim();
	const itemCounts = useMemo(() => {
		const counts = new Map<IdSchema.Type, number>();
		for (const { materialUid: uid } of readMaterialUsagesFn(project.config)) {
			counts.set(uid, (counts.get(uid) ?? 0) + 1);
		}
		return counts;
	}, [
		project.config,
	]);
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: project.config.materials.map((material) => ({
					value: material,
					terms: [
						material.title,
					],
					identityTerms: [
						material.uid,
					],
				})),
			}),
		[
			project.config.materials,
		],
	);
	const materials = useMemo(
		() => searchFn(search).filter(({ uid }) => filter === "all" || !itemCounts.has(uid)),
		[
			searchFn,
			search,
			filter,
			itemCounts,
		],
	);
	const emptyStatus = match({
		total: project.config.materials.length,
		filter,
		search,
	})
		.with(
			{
				total: 0,
			},
			() => ({
				icon: Layers3,
				title: "No materials yet",
				description: "Create a material, then assign it to an Item.",
			}),
		)
		.with(
			{
				filter: "unused",
				search: "",
			},
			() => ({
				icon: BadgeCheck,
				title: "No unused materials",
				description: "Every material is assigned to an Item or Atmosphere background.",
			}),
		)
		.otherwise(() => ({
			icon: SearchX,
			title: "No matching materials",
			description: "Try another search or change the active filter.",
		}));
	return (
		<StudioSectionPage
			fillContent={materials.length === 0}
			scrollRestorationId="studio-materials-list"
			header={
				<header className="flex min-w-0 items-center gap-2">
					<StudioHistoryBackButton
						from={studioEntry}
						to="./items/list"
						params={{
							projectId: project.projectId,
						}}
					/>
					<SearchInput
						value={query}
						onValueChangeFn={setQueryFn}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						placeholder={`Search materials... (${project.config.materials.length})`}
						data-ui="MaterialSearch"
					/>
					<PrimaryButtonLink
						data-action="create material"
						from={studioEntry}
						to="./materials/new"
						params={{
							projectId: project.projectId,
						}}
						className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
					>
						<Plus className="size-4" />
						New material
					</PrimaryButtonLink>
				</header>
			}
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
				className="flex flex-1 flex-col gap-4"
				data-ui="StudioMaterials"
			>
				<FormSectionDivider title="Materials" />
				<div
					ref={preview.hostRef}
					className="pointer-events-none invisible fixed left-0 top-0 size-66"
					data-ui="StudioMaterialRenderer"
				/>
				{materials.length === 0 ? (
					<Status
						icon={emptyStatus.icon}
						size="large"
						variant="flat"
						title={emptyStatus.title}
						description={emptyStatus.description}
					/>
				) : (
					<MaterialGrid
						materials={materials}
						rendererState={preview.state}
						itemCounts={itemCounts}
					/>
				)}
			</div>
		</StudioSectionPage>
	);
});
