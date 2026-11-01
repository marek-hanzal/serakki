import { MaterialSelector } from "~/material-authoring/ui/MaterialSelector";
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
import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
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
					title="Fallback"
					description="Used when no alternative matches, and in reference previews without a live Item."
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
								label="Base tile scale"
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
	const [focusRequest, setFocusRequestFn] =
		useState<useStudioCollectionSelectorController.FocusRequest>();
	const moveFn = (from: number, to: number) => {
		const next = [
			...alternatives,
		];
		const [entry] = next.splice(from, 1);
		if (entry === undefined || to < 0 || to >= alternatives.length) return;
		next.splice(to, 0, entry);
		form.setFieldValue("artwork.alternatives", next);
		setFocusRequestFn((current) => ({
			index: to,
			attempt: (current?.attempt ?? 0) + 1,
		}));
	};
	return (
		<form.AppField
			name="artwork.alternatives"
			mode="array"
		>
			{(field) => (
				<StudioCollectionSelector
					dataUi="StudioArtworkAlternatives"
					label="Alternatives"
					count={alternatives.length}
					focusRequest={validationFocus ?? focusRequest}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					navigationHeader={
						<StudioFormSectionDivider
							title="Alternatives"
							description="First matching Condition wins for each live Item. Edit Conditions in Logic. All appearances share the scale above; Production keeps its own Conditions."
						/>
					}
					itemLabelFn={(index) =>
						`${index + 1}. ${conditions.find(({ uid }) => uid === alternatives[index]?.conditionUid)?.title || "Choose a Condition"}`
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
					onRemoveFn={(index) => field.removeValue(index)}
				>
					{(index) => (
						<div
							className="grid gap-3"
							data-ui="StudioArtworkAlternative"
						>
							<StudioFormSectionDivider
								title={`Priority ${index + 1}`}
								variant="secondary"
								action={
									<div className="flex gap-1">
										<StudioIconButton
											data-action={`move appearance ${index + 1} up`}
											title="Move up"
											disabled={index === 0}
											onClick={() => moveFn(index, index - 1)}
										>
											<ArrowUp className="size-4" />
										</StudioIconButton>
										<StudioIconButton
											data-action={`move appearance ${index + 1} down`}
											title="Move down"
											disabled={index === alternatives.length - 1}
											onClick={() => moveFn(index, index + 1)}
										>
											<ArrowDown className="size-4" />
										</StudioIconButton>
									</div>
								}
							/>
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
