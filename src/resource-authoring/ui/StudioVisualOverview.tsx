import { WandSparkles } from "lucide-react";
import type { ReactNode } from "react";
import { StudioFormError } from "~/authoring-session/ui/StudioFormError";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useStudioVisualOverviewController } from "~/resource-authoring/ui/useStudioVisualOverviewController";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { LinkButton } from "~/ui/ui/LinkButton";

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
	const translator = useTranslator();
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
					label={translator.textFn("Dimensions")}
					value={
						preview.dimensions === undefined
							? "—"
							: `${preview.dimensions.width} × ${preview.dimensions.height} px`
					}
				/>
				<Fact
					label={translator.textFn("Byte size")}
					value={size === undefined ? "—" : formatByteSizeFn(size)}
				/>
			</FactList>
			<div className="grid min-h-48 min-w-0 flex-1 place-items-center [container-type:size]">
				{url === undefined ? (
					<p className="text-sm text-muted">
						<Tx label="Preparing image preview…" />
					</p>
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
	const translator = useTranslator();
	const { original, pack, optimizeAvailable, optimizing, optimizeError, optimizeFn } =
		useStudioVisualOverviewController({
			resource,
			url,
			packUrl,
		});
	return (
		<section
			className="mx-auto flex h-full min-h-0 w-11/12 min-w-0 flex-col gap-5 overflow-y-auto p-3"
			data-ui={dataUi}
		>
			<StudioRootCard dataUi={detailsDataUi}>
				<Fact
					label={translator.textFn("Resource UID")}
					mono
					value={resource.uid}
				/>
			</StudioRootCard>
			<div className="grid min-h-80 flex-1 grid-cols-2 gap-6">
				<VisualPreview
					dataUi={previewDataUi}
					preview={original}
					size={resource.size}
					title={translator.textFn("Original")}
					url={url}
				/>
				<VisualPreview
					dataUi={`${previewDataUi}Pack`}
					preview={pack}
					size={resource.pack?.size}
					title={translator.textFn("Game image")}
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
								<Tx label="Optimize" />
							</LinkButton>
						) : undefined
					}
				/>
			</div>
			{optimizeError === undefined ? null : <StudioFormError error={optimizeError} />}
		</section>
	);
};
