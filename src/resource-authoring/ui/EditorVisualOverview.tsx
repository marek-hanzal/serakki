import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useState } from "react";

import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";

import { useTranslator } from "~/translation/ui/useTranslator";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { Fact, FactList } from "~/ui/ui/FactList";

/** Presents canonical visual facts and a contained native-aspect preview. */
export const EditorVisualOverview = ({
	dataUi,
	detailsDataUi,
	previewDataUi,
	resource,
	url,
}: {
	readonly dataUi: string;
	readonly detailsDataUi: string;
	readonly previewDataUi: string;
	readonly resource: ProjectResourceSchema.Type;
	readonly url?: MediaUrl;
}) => {
	const translator = useTranslator();
	const [dimensions, setDimensionsFn] = useState<{
		readonly height: number;
		readonly url: MediaUrl;
		readonly width: number;
	}>();
	const currentDimensions = dimensions?.url === url ? dimensions : undefined;
	return (
		<section
			className="mx-auto flex h-full min-h-0 w-3/4 min-w-0 flex-col gap-3 overflow-y-auto p-3"
			data-ui={dataUi}
		>
			<EditorRootCard dataUi={detailsDataUi}>
				<FactList columns={3}>
					<Fact
						label={translator.textFn("Resource UID")}
						mono
						value={resource.uid}
					/>
					<Fact
						label={translator.textFn("Dimensions")}
						value={
							currentDimensions === undefined
								? translator.textFn("Reading image…")
								: `${currentDimensions.width} × ${currentDimensions.height} px`
						}
					/>
					<Fact
						label={translator.textFn("Byte size")}
						value={formatByteSizeFn(resource.size)}
					/>
				</FactList>
			</EditorRootCard>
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
							src={url}
							alt={`${resource.uid} preview`}
							className="size-full object-contain"
							draggable={false}
							onLoad={(event) =>
								setDimensionsFn({
									height: event.currentTarget.naturalHeight,
									url,
									width: event.currentTarget.naturalWidth,
								})
							}
						/>
					</div>
				)}
			</div>
		</section>
	);
};
