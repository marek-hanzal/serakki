import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { useMemo } from "react";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useMaterialResourceUrls } from "~/material-authoring/ui/useMaterialResourceUrls";
import { useAtmospherePreviewController } from "~/atmosphere-authoring/ui/useAtmospherePreviewController";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";

const Preview = (props: useAtmospherePreviewController.Props) => {
	const { hostRef, failed } = useAtmospherePreviewController(props);
	return (
		<div
			className="relative aspect-video overflow-hidden rounded-xl border border-line bg-canvas"
			data-ui="AtmospherePreviewViewport"
		>
			<div
				ref={hostRef}
				className="absolute inset-0"
			/>
			{failed ? (
				<p className="absolute inset-0 grid place-items-center bg-canvas text-sm text-muted">
					Preview unavailable
				</p>
			) : null}
		</div>
	);
};

/** One bounded, stable Board sample follows the draft and the chosen clock position. */
export const AtmospherePreview = ({
	lighting,
	time,
	onTimeChangeFn,
}: {
	readonly time: number;
	readonly lighting: AtmosphereLightingSchema.Type;
	readonly onTimeChangeFn?: (time: number) => void;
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
	const materials = useMemo(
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
							material,
						];
			}),
		[
			items,
			lighting,
			project.config.materials,
		],
	);
	const resources = useMaterialResourceUrls(materials);
	const validation = useMemo(
		() => AtmosphereLightingSchema.safeParse(lighting),
		[
			lighting,
		],
	);
	const content =
		validation.success && resources.ready ? (
			<Preview
				zoom={onTimeChangeFn === undefined ? undefined : 1.75}
				time={time}
				lighting={validation.data}
				items={items}
				config={project.config}
				resources={resources.urls}
			/>
		) : (
			<p className="text-sm text-muted">
				{validation.success ? "Loading preview…" : "Preview unavailable"}
			</p>
		);
	return (
		<section
			className="grid min-w-0 gap-3"
			data-ui="AtmospherePreview"
			data-preview-time={time}
		>
			{onTimeChangeFn === undefined ? null : (
				<StudioValueField
					as="div"
					label="Preview time"
					description="Samples the current draft at this game time."
				>
					<div className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-3">
						<StudioTimeInput
							dataUi="AtmospherePreviewTime"
							title="Preview time in HH:mm"
							time={time}
							onCommitFn={onTimeChangeFn}
						/>
						<input
							type="range"
							data-ui="AtmosphereTimeScrubber"
							title="Preview time"
							className="w-full accent-accent"
							min={0}
							max={1439}
							step={1}
							value={Math.floor(time)}
							onChange={(event) => onTimeChangeFn(event.currentTarget.valueAsNumber)}
						/>
					</div>
				</StudioValueField>
			)}
			{content}
		</section>
	);
};
