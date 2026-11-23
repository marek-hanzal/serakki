import { MaterialSelector } from "~studio/material-authoring/ui/MaterialSelector";
import { Image, Layers3 } from "lucide-react";
import { Markdown } from "~/primitive/ui/Markdown";

import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";
import { StudioForm } from "~studio/authoring-form/ui/StudioForm";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import { useStore } from "@tanstack/react-form";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { ArtworkTilePreview } from "~studio/item-authoring/ui/ArtworkTilePreview";

const defaultArtwork: FormValues["artwork"] = {
	scale: 1,
	materialUid: 0,
};

const ArtworkFields = StudioForm.withFieldGroup({
	defaultValues: defaultArtwork,
	render: ({ group }) => {
		return (
			<div className="grid grid-cols-[minmax(0,1fr)_12rem] items-start gap-4">
				<group.AppField name="materialUid">
					{(field) => (
						<MaterialSelector
							label="Material"
							value={field.state.value}
							error={readStudioFieldErrorFn(field.state.meta.errors)}
							onBlurFn={field.handleBlur}
							onChangeFn={field.handleChange}
						/>
					)}
				</group.AppField>
				<group.AppField name="scale">
					{(field) => (
						<StudioNumberControl
							label="Scale"
							description={
								<Markdown>
									{
										"Sizes the image inside one Board tile.\n\n**1** uses the full image canvas; **0.5** uses half. It never changes occupied cells.\n"
									}
								</Markdown>
							}
							error={readStudioFieldErrorFn(field.state.meta.errors)}
							min={0.25}
							max={1}
							step={0.01}
							name={field.name}
							value={field.state.value}
							onBlurFn={field.handleBlur}
							onChangeFn={field.handleChange}
							trailing={
								<StudioClearButton
									data-action="reset scale to 1"
									title="Reset to 1"
									disabled={field.state.value === defaultArtwork.scale}
									onClick={() => field.handleChange(defaultArtwork.scale)}
								/>
							}
						/>
					)}
				</group.AppField>
			</div>
		);
	},
});

/** The ordinary collection and pickers edit one ordered list in the existing Item draft. */
const ArtworkAlternatives = () => {
	const { form } = useFormSession();
	const artwork = useStore(form.store, ({ values }) => values.artwork);
	const conditions = useStore(form.store, ({ values }) => values.conditions);
	const issues = useFormValidationIssues(artwork);
	const validationFocus = useFormValidationFocus(artwork.alternatives);
	const alternatives = artwork.alternatives ?? [];

	return (
		<form.AppField
			name="artwork.alternatives"
			mode="array"
		>
			{(field) => (
				<StudioCollectionSelector
					dataUi="StudioArtworkAlternatives"
					label="Variants"
					count={alternatives.length}
					focusRequest={validationFocus}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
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
						field.handleChange([
							...alternatives,
							{
								conditionUid: 0,
								materialUid: 0,
							},
						])
					}
					onMoveFn={(from, to) => field.moveValue(from, to)}
					onRemoveFn={(index) => field.removeValue(index)}
				>
					{(index) => (
						<div
							className="grid min-w-0 gap-4"
							data-ui="StudioArtworkAlternative"
						>
							<form.AppField name={`artwork.alternatives[${index}].conditionUid`}>
								{(condition) => (
									<ConditionControl
										label="Condition"
										value={condition.state.value ?? 0}
										onBlurFn={condition.handleBlur}
										onChangeFn={condition.handleChange}
										error={readStudioFormValidationErrorFn(
											issues,
											"alternatives",
											index,
											"conditionUid",
										)}
									/>
								)}
							</form.AppField>
							<form.AppField name={`artwork.alternatives[${index}].materialUid`}>
								{(material) => (
									<MaterialSelector
										label="Material"
										value={material.state.value ?? 0}
										onBlurFn={material.handleBlur}
										onChangeFn={material.handleChange}
										error={readStudioFormValidationErrorFn(
											issues,
											"alternatives",
											index,
											"materialUid",
										)}
									/>
								)}
							</form.AppField>
						</div>
					)}
				</StudioCollectionSelector>
			)}
		</form.AppField>
	);
};

export const ArtworkSection = () => {
	const { form } = useFormSession();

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
				<ArtworkFields
					form={form}
					fields="artwork"
				/>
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
							<form.Subscribe
								selector={(state) =>
									[
										state.values.artwork,
										state.values.lighting,
									] as const
								}
							>
								{([artwork, lighting]) => (
									<ArtworkTilePreview
										className="aspect-square size-[min(80cqh,90cqw)] rounded-2xl border-2 border-accent"
										materialUid={artwork.materialUid}
										scale={artwork.scale}
										lighting={lighting}
									/>
								)}
							</form.Subscribe>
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
