import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { useMemo, useState } from "react";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useResourceUrls } from "~/authoring-session/ui/useResourceUrls";
import { readAtmospherePreviewSamplesFn } from "~/atmosphere-authoring/fn/readAtmospherePreviewSamplesFn";
import { useAtmospherePreviewController } from "~/atmosphere-authoring/ui/useAtmospherePreviewController";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";

interface PreviewProps extends useAtmospherePreviewController.Props {
	readonly label: string;
	readonly showCameraControls: boolean;
}

const Preview = ({ label, showCameraControls, ...props }: PreviewProps) => {
	const [camera, setCameraFn] = useState({
		x: 0,
		y: 0,
		zoom: 1,
	});
	const controller = useAtmospherePreviewController({
		...props,
		camera,
	});
	return (
		<figure
			className="grid min-w-0 gap-2"
			data-ui="AtmospherePreview"
			data-preview-phase={label}
			data-preview-time={props.time}
		>
			<figcaption className="flex items-center justify-between gap-3 text-sm">
				<span className="font-semibold">{label}</span>
				<span className="tabular-nums text-muted">{formatGameTimeFn(props.time)}</span>
			</figcaption>
			{showCameraControls ? (
				<div className="grid grid-cols-3 gap-3">
					<StudioNumberControl
						label="Preview pan X (px)"
						value={camera.x}
						min={-500}
						max={500}
						step={5}
						onChangeFn={(x) =>
							setCameraFn({
								...camera,
								x,
							})
						}
					/>
					<StudioNumberControl
						label="Preview pan Y (px)"
						value={camera.y}
						min={-500}
						max={500}
						step={5}
						onChangeFn={(y) =>
							setCameraFn({
								...camera,
								y,
							})
						}
					/>
					<StudioNumberControl
						label="Preview zoom"
						value={camera.zoom}
						min={0.5}
						max={4}
						step={0.1}
						onChangeFn={(zoom) =>
							setCameraFn({
								...camera,
								zoom,
							})
						}
					/>
				</div>
			) : null}
			<div className="relative aspect-[3/2] overflow-hidden rounded-xl border border-line bg-canvas">
				<div
					ref={controller.hostRef}
					className="size-full"
				/>
				{controller.failed ? (
					<p className="absolute inset-0 grid place-items-center bg-canvas text-sm text-muted">
						Preview unavailable
					</p>
				) : null}
			</div>
		</figure>
	);
};

/** All phases compare the same bounded, stable sample without changing the authored project. */
export const AtmospherePreviews = ({
	lighting,
	time,
	label = "Background",
}: {
	readonly time?: number;
	readonly label?: string;
	readonly lighting: AtmosphereLightingSchema.Type;
}) => {
	const project = useStudioProject();
	const items = useMemo(() => {
		const catalog = [
			...project.config.itemById.values(),
		].sort((a, b) => a.uid.localeCompare(b.uid));
		const count = Math.min(6, catalog.length);
		return Array.from(
			{
				length: count,
			},
			(_, index) => catalog[Math.floor((index * catalog.length) / count)],
		);
	}, [
		project.config.itemById,
	]);
	const resourceUids = useMemo(
		() =>
			[
				...items.map((item) => item.artwork.materialUid),
				...readAtmosphereBackgroundsFn(lighting).flatMap(({ background }) =>
					background?.materialUid === undefined
						? []
						: [
								background.materialUid,
							],
				),
			].flatMap((materialUid) => {
				const material = readArtworkMaterialFn({
					materials: project.config.materials,
					uid: materialUid,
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
						].filter((artworkUid) => artworkUid !== undefined);
			}),
		[
			items,
			lighting,
			project.config.materials,
		],
	);
	const resources = useResourceUrls(resourceUids);
	const validation = useMemo(
		() => AtmosphereLightingSchema.safeParse(lighting),
		[
			lighting,
		],
	);
	if (!validation.success) return <p className="text-sm text-muted">Preview unavailable</p>;
	if (resourceUids.some((uid) => !resources.has(uid)))
		return <p className="text-sm text-muted">Loading preview…</p>;
	return (
		<div
			className="grid grid-cols-2 gap-4 data-[ui-single=true]:grid-cols-1"
			{...readDataUiFn({
				dataUi: "AtmospherePreviews",
				state: {
					single: time !== undefined,
				},
			})}
		>
			{(time === undefined
				? readAtmospherePreviewSamplesFn(validation.data)
				: [
						{
							label,
							time,
						},
					]
			).map((sample) => (
				<Preview
					key={sample.label}
					label={sample.label}
					showCameraControls={time !== undefined}
					time={sample.time}
					lighting={validation.data}
					items={items}
					config={project.config}
					resources={resources}
				/>
			))}
		</div>
	);
};
