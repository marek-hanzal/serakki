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
import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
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
							description="Nearby lights can cast this Item's shadow. The Item can receive and emit light with either setting."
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
						description="Aligns all shadows of this Item horizontally. 0 follows the picture; 25 moves the shadows a quarter of a tile right, −25 left. The picture stays in place."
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
						description="Aligns all shadows vertically: 25 moves them a quarter of a tile down, −25 up. The offset follows the Board axes as the light moves."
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
					description="A soft, dense outline just below the picture makes the Item feel grounded. This color darkens the lit Board underneath, so the outline fades into darkness rather than glowing at night. Choose white to turn it off. This works even when Cast shadows is off."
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
