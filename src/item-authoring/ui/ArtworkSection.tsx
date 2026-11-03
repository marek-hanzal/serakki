import { MaterialSelector } from "~/material-authoring/ui/MaterialSelector";
import { Layers3, Paintbrush } from "lucide-react";
import { Markdown } from "~/ui/ui/Markdown";
import { ArtworkTilePreview } from "~/item-authoring/ui/ArtworkTilePreview";

import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioForm } from "~/authoring-form/ui/StudioForm";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import type { FormValues } from "~/item-authoring/type/FormValues";
import { useStore } from "@tanstack/react-form";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";

const defaultArtwork: FormValues["artwork"] = {
	scale: 1,
	materialUid: "",
};

const ArtworkFields = StudioForm.withFieldGroup({
	defaultValues: defaultArtwork,
	render: ({ group }) => {
		return (
			<>
				<StudioFormSectionDivider
					icon={Paintbrush}
					title="Appearance"
					description="The Item's usual look. Used when no Variant's Condition is met, and in catalogue and reference previews."
				/>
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
							/>
						)}
					</group.AppField>
				</div>
			</>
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
					navigationHeader={
						<StudioFormSectionDivider
							icon={Layers3}
							title="Variants"
							description="Give the Item a different look when a Condition is met. Variants are checked from top to bottom; the first match supplies the Material. Use Move up / Move down to change their order. Create Conditions in Logic. Every Variant uses the Scale above; Production has its own Conditions."
						/>
					}
					itemLabelFn={(index) =>
						`Variant ${index + 1} — ${conditions.find(({ uid }) => uid === alternatives[index]?.conditionUid)?.title || "Choose a Condition"}`
					}
					onAddFn={() =>
						field.handleChange([
							...alternatives,
							{
								conditionUid: "",
								materialUid: "",
							},
						])
					}
					onMoveFn={(from, to) => field.moveValue(from, to)}
					onRemoveFn={(index) => field.removeValue(index)}
				>
					{(index) => (
						<div
							className="grid gap-3"
							data-ui="StudioArtworkAlternative"
						>
							<StudioFormSectionDivider
								title={`Variant ${index + 1}`}
								variant="secondary"
							/>
							<div className="grid grid-cols-2 items-start gap-4">
								<form.AppField name={`artwork.alternatives[${index}].conditionUid`}>
									{(condition) => (
										<ConditionControl
											label="Condition"
											value={condition.state.value ?? ""}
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
											value={material.state.value ?? ""}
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
			className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-3"
			data-ui="StudioArtworkForm"
		>
			<StudioFormCard>
				<ArtworkFields
					form={form}
					fields="artwork"
				/>
				<ArtworkAlternatives />
			</StudioFormCard>
			<div
				className="grid min-h-0 min-w-0 [container-type:size]"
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
						<div
							className="grid min-h-0 min-w-0 place-items-center"
							data-ui="StudioArtworkPreviews"
						>
							<ArtworkTilePreview
								className="aspect-square size-[min(72cqh,90cqw)] rounded-2xl border-2 border-accent"
								materialUid={artwork.materialUid}
								scale={artwork.scale}
								lighting={lighting}
							/>
						</div>
					)}
				</form.Subscribe>
			</div>
		</section>
	);
};
