import type { z } from "zod";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { WandSparkles } from "lucide-react";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useStudioVisualOverviewController } from "~studio/resource-authoring/ui/useStudioVisualOverviewController";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { formatByteSizeFn } from "~studio/studio-control/fn/formatByteSizeFn";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { CopyButton } from "~studio/studio-control/ui/CopyButton";

/** Shows the authoritative visual, its sizes and the Optimize command for its game image. */
export const StudioVisualOverview = ({
	dataUi,
	detailsDataUi,
	previewDataUi,
	resource,
	url,
}: {
	readonly dataUi: string;
	readonly detailsDataUi: string;
	readonly previewDataUi: string;
	readonly resource: z.infer<typeof ResourceProjectionSchema>;
	readonly url?: MediaUrl;
}) => {
	const { optimizeAvailable, optimizing, optimizeError, optimizeFn } =
		useStudioVisualOverviewController({
			resourceUid: resource.uid,
			version: resource.version,
		});
	return (
		<Scrollable
			as="section"
			className="mx-auto flex h-full min-h-0 w-11/12 min-w-0 flex-col gap-5 p-3"
			data-ui={dataUi}
		>
			<StudioRootCard dataUi={detailsDataUi}>
				<FactList columns={3}>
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
					<Fact
						label="Size"
						value={formatByteSizeFn(resource.size)}
					/>
					<Fact
						label="Game image size"
						value={
							resource.pack === undefined ? "—" : formatByteSizeFn(resource.pack.size)
						}
					/>
				</FactList>
			</StudioRootCard>
			<div
				className="flex min-h-80 min-w-0 flex-1 flex-col gap-3"
				data-ui={previewDataUi}
			>
				{optimizeAvailable ? (
					<LinkButton
						data-action={`optimize ${resource.type} ${resource.uid}`}
						data-ui="StudioVisualOptimize"
						className="inline-flex items-center gap-1.5 self-end text-sm text-muted"
						disabled={optimizing}
						cursorIntent={optimizing ? "progress" : undefined}
						onClick={optimizeFn}
					>
						<WandSparkles className="size-4" />
						Optimize
					</LinkButton>
				) : null}
				<div className="grid min-h-48 min-w-0 flex-1 place-items-center [container-type:size]">
					{url === undefined ? (
						<p className="text-sm text-muted">Preparing image preview…</p>
					) : (
						<div className="grid size-[min(80cqh,100cqw)] place-items-center overflow-hidden rounded-2xl border-2 border-accent bg-canvas/70">
							<MediaImage
								// A new body version retires the native image, including aliased URLs.
								key={`${resource.uid}:${resource.version}`}
								src={url}
								alt={resource.title}
								className="size-full object-contain"
								draggable={false}
							/>
						</div>
					)}
				</div>
			</div>
			{optimizeError === undefined ? null : <StudioFormError error={optimizeError} />}
		</Scrollable>
	);
};
