import { useMemo } from "react";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useResourceUrls } from "~/authoring-session/ui/useResourceUrls";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { useAtmospherePreviewController } from "~/atmosphere-authoring/ui/useAtmospherePreviewController";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { match, P } from "ts-pattern";

type SpacePreviewValue = Pick<
	SpaceSchema.Type,
	"width" | "height" | "mask" | "board" | "atmosphereUid"
>;

const ReadySpacePreview = (props: useAtmospherePreviewController.Props) => {
	const { hostRef, failed } = useAtmospherePreviewController(props);
	return (
		<div className="relative h-[min(65dvh,48rem)] min-h-80 overflow-hidden rounded-xl border border-line bg-canvas">
			<div
				ref={hostRef}
				className="pointer-events-none size-full"
			/>
			{failed ? (
				<p className="absolute inset-0 grid place-items-center bg-canvas text-sm text-muted">
					Preview unavailable
				</p>
			) : null}
		</div>
	);
};

/** Authored base visuals at noon, without a Worker, simulation, gestures or saved-game state. */
export const SpacePreview = ({ space }: { readonly space: SpacePreviewValue }) => {
	const project = useStudioProject();
	const lighting = project.config.atmospheres.find(
		({ uid }) => uid === space.atmosphereUid,
	)?.lighting;
	const geometry = useMemo(
		() => ({
			width: space.width,
			height: space.height,
			mask: space.mask,
			// Draft guides and stranded Items stay editable but have no physical preview cell.
			board: space.board.filter((position) =>
				isSpaceCellFn({
					geometry: space,
					position,
				}),
			),
		}),
		[
			space.width,
			space.height,
			space.mask,
			space.board,
		],
	);
	const resourceUids = useMemo(() => {
		const materialUids = new Set([
			...geometry.board.flatMap(({ itemUid }) => {
				const item = project.config.itemById.get(itemUid);
				return item === undefined
					? []
					: [
							item.artwork.materialUid,
						];
			}),
			...(lighting === undefined
				? []
				: readAtmosphereBackgroundsFn(lighting).flatMap(({ background }) =>
						background?.materialUid === undefined
							? []
							: [
									background.materialUid,
								],
					)),
		]);
		return [
			...new Set(
				[
					...materialUids,
				].flatMap((uid) => {
					const material = readArtworkMaterialFn({
						materials: project.config.materials,
						uid,
					});
					return material === undefined
						? []
						: [
								material.artworkUid,
								material.normal?.artworkUid,
								material.roughness?.artworkUid,
								material.metallic?.artworkUid,
								material.specular?.artworkUid,
								material.emissive?.artworkUid,
								material.glow?.artworkUid,
							].filter((uid) => uid !== undefined);
				}),
			),
		];
	}, [
		geometry.board,
		lighting,
		project.config.itemById,
		project.config.materials,
	]);
	const resources = useResourceUrls(resourceUids);
	const validSize = SizeSchema.safeParse({
		width: space.width,
		height: space.height,
	}).success;
	return (
		<figure
			className="grid min-w-0 content-start gap-3"
			data-ui="SpacePreview"
		>
			<figcaption className="flex items-center justify-between text-sm font-semibold">
				<span>Space preview</span>
				<span className="font-normal tabular-nums text-muted">{formatGameTimeFn(720)}</span>
			</figcaption>
			{match({
				lighting,
				validSize,
				loading: resourceUids.some((uid) => !resources.has(uid)),
			})
				.with(
					{
						lighting: P.nonNullable,
						validSize: true,
						loading: false,
					},
					({ lighting }) => (
						<ReadySpacePreview
							lighting={lighting}
							time={720}
							space={geometry}
							config={project.config}
							resources={resources}
						/>
					),
				)
				.with(
					{
						lighting: P.nonNullable,
						validSize: true,
						loading: true,
					},
					() => <p className="text-sm text-muted">Loading preview…</p>,
				)
				.otherwise(() => (
					<p className="text-sm text-muted">Preview unavailable</p>
				))}
		</figure>
	);
};
