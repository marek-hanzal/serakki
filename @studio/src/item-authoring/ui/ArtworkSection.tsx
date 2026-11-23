import { MaterialSelector } from "~studio/material-authoring/ui/MaterialSelector";
import { Image, Layers3 } from "lucide-react";
import { Markdown } from "~/primitive/ui/Markdown";

import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { ArtworkTilePreview } from "~studio/item-authoring/ui/ArtworkTilePreview";
import { ArtworkAlternatives } from "~studio/item-authoring/ui/ArtworkAlternatives";

const defaultScale = 1;

export const ArtworkSection = () => {
	const {
		value: { artwork, lighting },
		updateFn,
		validationIssues,
	} = useFormSession();
	const editArtworkFn = (change: Partial<FormValues["artwork"]>) =>
		updateFn((current) => ({
			...current,
			artwork: {
				...current.artwork,
				...change,
			},
		}));

	return (
		<section
			className="grid min-w-0 gap-3"
			data-ui="StudioArtworkForm"
		>
			<StudioRootCard dataUi="StudioFormCard">
				<FormSectionDivider
					icon={Image}
					title="Artwork"
					description="The Item's usual look. Used when no Variant's Condition is met, and in catalogue and reference previews."
				/>
				<div className="grid grid-cols-[minmax(0,1fr)_12rem] items-start gap-4">
					<MaterialSelector
						label="Material"
						value={artwork.materialUid}
						error={readStudioFormValidationErrorFn(
							validationIssues,
							"artwork",
							"materialUid",
						)}
						onChangeFn={(materialUid) =>
							editArtworkFn({
								materialUid,
							})
						}
					/>
					<StudioNumberControl
						label="Scale"
						description={
							<Markdown>
								{
									"Sizes the image inside one Board tile.\n\n**1** uses the full image canvas; **0.5** uses half. It never changes occupied cells.\n"
								}
							</Markdown>
						}
						error={readStudioFormValidationErrorFn(
							validationIssues,
							"artwork",
							"scale",
						)}
						min={0.25}
						max={1}
						step={0.01}
						name="artwork.scale"
						value={artwork.scale}
						onChangeFn={(scale) =>
							editArtworkFn({
								scale,
							})
						}
						trailing={
							<StudioClearButton
								data-action="reset scale to 1"
								title="Reset to 1"
								disabled={artwork.scale === defaultScale}
								onClick={() =>
									editArtworkFn({
										scale: defaultScale,
									})
								}
							/>
						}
					/>
				</div>
				<StudioFormDetailPanel
					title="Artwork preview"
					fill
					icon={Image}
					selectionKey="artwork-preview"
					triggerFn={(openFn) => (
						<StudioPanelOpenButton
							data-action="open artwork preview"
							label="View artwork"
							icon={Image}
							onOpenFn={openFn}
						/>
					)}
				>
					{() => (
						// The pane previews the same unsaved Material, Scale and Lighting edited by this Item.
						<div
							className="grid h-full min-h-0 min-w-0 place-items-center [container-type:size]"
							data-ui="StudioArtworkPreviewArea"
						>
							<ArtworkTilePreview
								className="aspect-square size-[min(80cqh,90cqw)] rounded-2xl border-2 border-accent"
								materialUid={artwork.materialUid}
								scale={artwork.scale}
								lighting={lighting}
							/>
						</div>
					)}
				</StudioFormDetailPanel>
				<FormSectionDivider
					icon={Layers3}
					title="Variants"
					description="The first Variant whose Condition is met supplies the Material. Move variants up or down to change their priority. All use the same Scale."
				/>
				<ArtworkAlternatives />
			</StudioRootCard>
		</section>
	);
};
