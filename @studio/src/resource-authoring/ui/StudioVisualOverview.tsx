import { Scrollable } from "~/primitive/ui/Scrollable";
import { WandSparkles } from "lucide-react";
import type { ReactNode } from "react";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useStudioVisualOverviewController } from "~studio/resource-authoring/ui/useStudioVisualOverviewController";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { formatByteSizeFn } from "~studio/studio-control/fn/formatByteSizeFn";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { CopyButton } from "~studio/studio-control/ui/CopyButton";

interface StudioVisualOverviewProps extends useStudioVisualOverviewController.Props {
	readonly dataUi: string;
	readonly detailsDataUi: string;
	readonly previewDataUi: string;
}

/** Each preview measures the body it actually displays, including independent pack replacement. */
const VisualPreview = ({
	actions,
	dataUi,
	preview,
	size,
	title,
	url,
}: {
	readonly actions?: ReactNode;
	readonly dataUi: string;
	readonly preview: useStudioVisualOverviewController.Output["original"];
	readonly size: number | undefined;
	readonly title: string;
	readonly url: MediaUrl | undefined;
}) => {
	return (
		<div
			className="flex min-h-0 min-w-0 flex-col gap-3"
			data-ui={dataUi}
		>
			<div className="flex min-h-8 items-center justify-between gap-3">
				<h2 className="font-semibold">{title}</h2>
				{actions}
			</div>
			<FactList columns={2}>
				<Fact
					label="Dimensions"
					value={
						preview.dimensions === undefined
							? "—"
							: `${preview.dimensions.width} × ${preview.dimensions.height} px`
					}
				/>
				<Fact
					label="Size"
					value={size === undefined ? "—" : formatByteSizeFn(size)}
				/>
			</FactList>
			<div className="grid min-h-48 min-w-0 flex-1 place-items-center [container-type:size]">
				{url === undefined ? (
					<p className="text-sm text-muted">Preparing image preview…</p>
				) : (
					<div className="grid size-[min(80cqh,100cqw)] place-items-center overflow-hidden rounded-2xl border-2 border-accent bg-canvas/70">
						<MediaImage
							key={preview.imageKey}
							src={url}
							alt={title}
							className="size-full object-contain"
							draggable={false}
							onLoad={(event) => preview.onImageLoadFn(event.currentTarget)}
						/>
					</div>
				)}
			</div>
		</div>
	);
};

/** Shows the authoritative original beside the exact prepared body copied by Build. */
export const StudioVisualOverview = ({
	dataUi,
	detailsDataUi,
	previewDataUi,
	resource,
	url,
	packUrl,
}: StudioVisualOverviewProps) => {
	const { original, pack, optimizeAvailable, optimizing, optimizeError, optimizeFn } =
		useStudioVisualOverviewController({
			resource,
			url,
			packUrl,
		});
	return (
		<Scrollable
			as="section"
			className="mx-auto flex h-full min-h-0 w-11/12 min-w-0 flex-col gap-5 p-3"
			data-ui={dataUi}
		>
			<StudioRootCard dataUi={detailsDataUi}>
				<Fact
					label="Resource UID"
					mono
					value={
						<div className="flex items-center gap-2">
							<span className="min-w-0">{resource.uid}</span>
							<CopyButton
								value={String(resource.uid)}
								title="Copy resource UID"
							/>
						</div>
					}
				/>
			</StudioRootCard>
			<div className="grid min-h-80 flex-1 grid-cols-2 gap-6">
				<VisualPreview
					dataUi={previewDataUi}
					preview={original}
					size={resource.size}
					title="Original"
					url={url}
				/>
				<VisualPreview
					dataUi={`${previewDataUi}Pack`}
					preview={pack}
					size={resource.pack?.size}
					title="Game image"
					url={packUrl}
					actions={
						optimizeAvailable ? (
							<LinkButton
								data-action={`optimize ${resource.type} ${resource.uid}`}
								data-ui="StudioVisualOptimize"
								className="inline-flex items-center gap-1.5 text-sm text-muted"
								disabled={optimizing}
								cursorIntent={optimizing ? "progress" : undefined}
								onClick={optimizeFn}
							>
								<WandSparkles className="size-4" />
								Optimize
							</LinkButton>
						) : undefined
					}
				/>
			</div>
			{optimizeError === undefined ? null : <StudioFormError error={optimizeError} />}
		</Scrollable>
	);
};
