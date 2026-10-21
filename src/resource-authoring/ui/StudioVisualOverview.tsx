import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioVisualOverviewController } from "~/resource-authoring/ui/useStudioVisualOverviewController";

import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";

import { useTranslator } from "~/translation/ui/useTranslator";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

interface StudioVisualOverviewProps extends useStudioVisualOverviewController.Props {
	readonly dataUi: string;
	readonly detailsDataUi: string;
	readonly previewDataUi: string;
}

/** Presents canonical visual facts and a contained native-aspect preview. */
export const StudioVisualOverview = ({
	dataUi,
	detailsDataUi,
	previewDataUi,
	resource,
	url,
}: StudioVisualOverviewProps) => {
	const translator = useTranslator();
	const { dimensions, imageKey, onImageLoadFn } = useStudioVisualOverviewController({
		resource,
		url,
	});
	return (
		<section
			className="mx-auto flex h-full min-h-0 w-3/4 min-w-0 flex-col gap-3 overflow-y-auto p-3"
			data-ui={dataUi}
		>
			<StudioRootCard dataUi={detailsDataUi}>
				<FactList columns={3}>
					<Fact
						label={translator.textFn("Resource UID")}
						mono
						value={resource.uid}
					/>
					<Fact
						label={translator.textFn("Dimensions")}
						value={
							dimensions === undefined
								? translator.textFn("Reading image…")
								: `${dimensions.width} × ${dimensions.height} px`
						}
					/>
					<Fact
						label={translator.textFn("Byte size")}
						value={formatByteSizeFn(resource.size)}
					/>
				</FactList>
			</StudioRootCard>
			<div
				className="grid min-h-48 min-w-0 flex-1 place-items-center [container-type:size]"
				data-ui={previewDataUi}
			>
				{url === undefined ? (
					<p className="text-sm text-muted">
						{translator.textFn("Preparing image preview…")}
					</p>
				) : (
					<div className="grid size-[min(80cqh,100cqw)] place-items-center overflow-hidden rounded-2xl border-2 border-accent bg-canvas/70">
						<MediaImage
							key={imageKey}
							src={url}
							alt={`${resource.uid} preview`}
							className="size-full object-contain"
							draggable={false}
							onLoad={(event) => onImageLoadFn(event.currentTarget)}
						/>
					</div>
				)}
			</div>
		</section>
	);
};
