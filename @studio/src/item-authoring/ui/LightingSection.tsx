import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { Check, X } from "lucide-react";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { ShadowOffsetSchema } from "~/lighting/schema/ShadowOffsetSchema";
import { LightSourceCard } from "~studio/item-authoring/ui/LightSourceCard";

/** Authors illumination independently of material emission and bloom. */
export const LightingSection = () => {
	const { value, editFn, validationIssues } = useFormSession();
	const lighting: ItemLightingSchema.Type = value.lighting ?? DefaultItemLighting;
	const setLightingFn = (next: ItemLightingSchema.Type) =>
		editFn({
			lighting: next,
		});
	return (
		<div
			className="grid gap-6"
			data-ui="StudioItemLighting"
		>
			<StudioRootCard dataUi="StudioFormCard">
				<FormSectionDivider title="Shadows" />
				<div className="grid grid-cols-4 gap-4">
					<div className="col-span-2">
						<StudioChoiceControl
							label="Cast shadows"
							field={ItemLightingSchema.shape.shadow}
							value={lighting.shadow ? "yes" : "no"}
							onChangeFn={(choice) =>
								setLightingFn({
									...lighting,
									shadow: choice === "yes",
								})
							}
							options={[
								{
									value: "yes",
									label: "Yes",
									icon: Check,
									description:
										"Cast shadows when nearby lights shine on this Item.",
								},
								{
									value: "no",
									label: "No",
									icon: X,
									description:
										"Skip this Item's shadows for flat decorations or a simpler scene.",
								},
							]}
						/>
					</div>
					<StudioNumberControl
						name="lighting.shadowOffset.x"
						label="Offset X (%)"
						field={ShadowOffsetSchema.shape.x}
						value={lighting.shadowOffset.x}
						error={readStudioFormValidationErrorFn(
							validationIssues,
							"lighting",
							"shadowOffset",
							"x",
						)}
						onChangeFn={(x) =>
							setLightingFn({
								...lighting,
								shadowOffset: {
									...lighting.shadowOffset,
									x,
								},
							})
						}
					/>
					<StudioNumberControl
						name="lighting.shadowOffset.y"
						label="Offset Y (%)"
						field={ShadowOffsetSchema.shape.y}
						value={lighting.shadowOffset.y}
						error={readStudioFormValidationErrorFn(
							validationIssues,
							"lighting",
							"shadowOffset",
							"y",
						)}
						onChangeFn={(y) =>
							setLightingFn({
								...lighting,
								shadowOffset: {
									...lighting.shadowOffset,
									y,
								},
							})
						}
					/>
				</div>
			</StudioRootCard>
			<StudioRootCard dataUi="StudioFormCard">
				<FormSectionDivider title="Contact shadow" />
				<StudioValueField
					label="Color"
					field={ItemLightingSchema.shape.occlusionColor}
				>
					<input
						type="color"
						className={`${StudioInputClassName} cursor-pointer p-1`}
						value={lighting.occlusionColor}
						onChange={(event) =>
							setLightingFn({
								...lighting,
								occlusionColor: event.currentTarget.value.toUpperCase(),
							})
						}
					/>
				</StudioValueField>
			</StudioRootCard>
			<LightSourceCard lighting={lighting} />
		</div>
	);
};
