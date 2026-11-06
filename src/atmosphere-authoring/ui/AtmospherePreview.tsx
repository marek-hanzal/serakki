import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { readAtmosphereTimelineSegmentFn } from "~/atmosphere/fn/readAtmosphereTimelineSegmentFn";
import type { AtmosphereTimelineFrameSchema } from "~/atmosphere/schema/AtmosphereTimelineFrameSchema";
import { useMemo } from "react";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useMaterialResourceUrls } from "~/material-authoring/ui/useMaterialResourceUrls";
import { useAtmospherePreviewController } from "~/atmosphere-authoring/ui/useAtmospherePreviewController";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { LinkButton } from "~/ui/ui/LinkButton";

const Preview = (props: useAtmospherePreviewController.Props) => {
	const { hostRef, failed } = useAtmospherePreviewController({
		...props,
		atmosphereOnly: true,
	});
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
	onPointOpenFn,
}: {
	readonly time: number;
	readonly lighting: AtmosphereLightingSchema.Type;
	readonly onTimeChangeFn?: (time: number) => void;
	readonly onPointOpenFn?: (pointUid: string) => void;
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
	const { point, blend } = readAtmosphereTimelineSegmentFn(validation.data, time);
	const renderPointLinkFn = (point: AtmosphereTimelineFrameSchema.Type) => {
		const title = point.title.trim() || "Untitled point";
		return (
			<LinkButton
				data-action={`open atmosphere point ${point.uid}`}
				className="min-w-0 truncate"
				title={title}
				onClick={() => onPointOpenFn?.(point.uid)}
			>
				{title}
			</LinkButton>
		);
	};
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
					description="Shows the current draft at this game time. Only the Atmosphere lights the sample."
					labelSuffix={
						point === undefined || onPointOpenFn === undefined ? null : (
							<span className="flex min-w-0 items-center gap-1">
								<span className="text-subtle">·</span>
								{renderPointLinkFn(point)}
								{blend === undefined || blend.elapsed === 0 ? null : (
									<>
										<span className="text-subtle">→</span>
										{renderPointLinkFn(blend.target)}
									</>
								)}
							</span>
						)
					}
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
							className="w-full cursor-grab accent-accent active:cursor-grabbing disabled:cursor-not-allowed"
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
