// long-file: 268 lines; one Artwork section: base artwork fields, its preview and the ordered Variant collection edit the same artwork draft.
import { MaterialSelector } from "~studio/material-authoring/ui/MaterialSelector";
import { Image, Layers3 } from "lucide-react";
import { Markdown } from "~/primitive/ui/Markdown";

import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { ArtworkTilePreview } from "~studio/item-authoring/ui/ArtworkTilePreview";

const defaultScale = 1;

/** The ordinary collection and pickers edit one ordered list in the existing Item draft. */
const ArtworkAlternatives = () => {
	const {
		value: { artwork, conditions },
		updateFn,
	} = useFormSession();
	const issues = useFormValidationIssues(artwork);
	const validationFocus = useFormValidationFocus(artwork.alternatives);
	const alternatives = artwork.alternatives ?? [];
	const editAlternativesFn = (
		edit: (
			current: NonNullable<FormValues["artwork"]["alternatives"]>,
		) => FormValues["artwork"]["alternatives"],
	) =>
		updateFn((current) => ({
			...current,
			artwork: {
				...current.artwork,
				alternatives: edit(current.artwork.alternatives ?? []),
			},
		}));
	const editAlternativeFn = (
		index: number,
		change: Partial<NonNullable<FormValues["artwork"]["alternatives"]>[number]>,
	) =>
		editAlternativesFn((current) =>
			current.map((alternative, candidate) =>
				candidate === index
					? {
							...alternative,
							...change,
						}
					: alternative,
			),
		);

	return (
		<StudioCollectionSelector
			dataUi="StudioArtworkAlternatives"
			label="Variants"
			count={alternatives.length}
			focusRequest={validationFocus}
			error={
				issues.find(({ path }) => path.length === 1 && path[0] === "alternatives")?.message
			}
			panel={{
				title: "Variants",
				entryTitle: "Variant",
				entryTitleFn: (index) => `Variant ${index + 1}`,
				openLabel: "View variants",
				openAction: "open artwork variants",
				createLabel: "Create variant",
				icon: Layers3,
			}}
			itemLabelFn={(index) =>
				`Variant ${index + 1} · ${conditions.find(({ uid }) => uid === alternatives[index]?.conditionUid)?.title || "Choose a Condition"}`
			}
			onAddFn={() =>
				editAlternativesFn((current) =>
					editStudioCollectionFn(current, {
						type: "append",
						value: {
							conditionUid: 0,
							materialUid: 0,
						},
					}),
				)
			}
			onMoveFn={(from, to) =>
				editAlternativesFn((current) =>
					editStudioCollectionFn(current, {
						type: "move",
						from,
						to,
					}),
				)
			}
			onRemoveFn={(index) =>
				editAlternativesFn((current) =>
					editStudioCollectionFn(current, {
						type: "remove",
						index,
					}),
				)
			}
		>
			{(index) => (
				<div
					className="grid min-w-0 gap-4"
					data-ui="StudioArtworkAlternative"
				>
					<ConditionControl
						label="Condition"
						value={alternatives[index]?.conditionUid ?? 0}
						onChangeFn={(conditionUid) =>
							editAlternativeFn(index, {
								conditionUid,
							})
						}
						error={readStudioFormValidationErrorFn(
							issues,
							"alternatives",
							index,
							"conditionUid",
						)}
					/>
					<MaterialSelector
						label="Material"
						value={alternatives[index]?.materialUid ?? 0}
						onChangeFn={(materialUid) =>
							editAlternativeFn(index, {
								materialUid,
							})
						}
						error={readStudioFormValidationErrorFn(
							issues,
							"alternatives",
							index,
							"materialUid",
						)}
					/>
				</div>
			)}
		</StudioCollectionSelector>
	);
};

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
			<StudioFormCard>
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
			</StudioFormCard>
		</section>
	);
};
