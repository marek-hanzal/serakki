import { useMemo } from "react";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useResourceUrls } from "~/authoring-session/ui/useResourceUrls";
import { readAtmospherePreviewSamplesFn } from "~/atmosphere-authoring/fn/readAtmospherePreviewSamplesFn";
import { useAtmospherePreviewController } from "~/atmosphere-authoring/ui/useAtmospherePreviewController";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";

interface PreviewProps extends useAtmospherePreviewController.Props {
	readonly label: string;
}

const Preview = ({ label, ...props }: PreviewProps) => {
	const controller = useAtmospherePreviewController(props);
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
}: {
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
			items.flatMap((item) => [
				...item.artwork.default.flatMap((uid) => {
					const material = readArtworkMaterialFn({
						materials: project.config.materials,
						uid,
					});
					return material === undefined
						? []
						: [
								material.artworkUid,
								material.normal?.artworkUid,
								material.roughness.artworkUid,
								material.metallic.artworkUid,
								material.specular.artworkUid,
							].filter((artworkUid) => artworkUid !== undefined);
				}),
				...(item.artwork.effect === undefined
					? []
					: [
							item.artwork.effect.artworkUid,
						]),
			]),
		[
			items,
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
			className="grid grid-cols-2 gap-4"
			data-ui="AtmospherePreviews"
		>
			{readAtmospherePreviewSamplesFn(validation.data).map((sample) => (
				<Preview
					key={sample.label}
					label={sample.label}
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
