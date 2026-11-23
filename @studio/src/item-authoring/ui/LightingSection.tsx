import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { Check, X } from "lucide-react";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { LightSourceCard } from "~studio/item-authoring/ui/LightSourceCard";

/** Authors illumination independently of material emission and bloom. */
export const LightingSection = () => {
	const { form } = useFormSession();
	return (
		<form.Subscribe selector={(state) => state.values.lighting}>
			{(value) => {
				const lighting: ItemLightingSchema.Type = value ?? DefaultItemLighting;
				return (
					<div
						className="grid gap-6"
						data-ui="StudioItemLighting"
					>
						<StudioFormCard>
							<FormSectionDivider title="Shadows" />
							<div className="grid grid-cols-4 gap-4">
								<div className="col-span-2">
									<StudioChoiceControl
										label="Cast shadows"
										description="Nearby lights can cast this Item's shadow. The Item can receive and emit light with either setting."
										value={lighting.shadow ? "yes" : "no"}
										onChangeFn={(choice) =>
											form.setFieldValue("lighting", {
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
								<form.AppField name="lighting.shadowOffset.x">
									{(field) => (
										<StudioNumberControl
											name={field.name}
											label="Offset X (%)"
											description="Aligns all shadows of this Item horizontally. 0 follows the picture; 25 moves the shadows a quarter of a tile right, −25 left. The picture stays in place."
											value={lighting.shadowOffset.x}
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											onBlurFn={field.handleBlur}
											onChangeFn={(x) =>
												form.setFieldValue("lighting", {
													...lighting,
													shadowOffset: {
														...lighting.shadowOffset,
														x,
													},
												})
											}
										/>
									)}
								</form.AppField>
								<form.AppField name="lighting.shadowOffset.y">
									{(field) => (
										<StudioNumberControl
											name={field.name}
											label="Offset Y (%)"
											description="Aligns all shadows vertically: 25 moves them a quarter of a tile down, −25 up. The offset follows the Board axes as the light moves."
											value={lighting.shadowOffset.y}
											error={readStudioFieldErrorFn(field.state.meta.errors)}
											onBlurFn={field.handleBlur}
											onChangeFn={(y) =>
												form.setFieldValue("lighting", {
													...lighting,
													shadowOffset: {
														...lighting.shadowOffset,
														y,
													},
												})
											}
										/>
									)}
								</form.AppField>
							</div>
						</StudioFormCard>
						<StudioFormCard>
							<FormSectionDivider title="Contact shadow" />
							<form.AppField name="lighting.occlusionColor">
								{(field) => (
									<StudioValueField
										label="Color"
										description="A soft, dense outline just below the picture makes the Item feel grounded. This color darkens the lit Board underneath, so the outline fades into darkness rather than glowing at night. Choose white to turn it off. This works even when Cast shadows is off."
									>
										<input
											type="color"
											className={`${StudioInputClassName} cursor-pointer p-1`}
											value={lighting.occlusionColor}
											onChange={(event) =>
												form.setFieldValue("lighting", {
													...lighting,
													occlusionColor:
														event.currentTarget.value.toUpperCase(),
												})
											}
											onBlur={field.handleBlur}
										/>
									</StudioValueField>
								)}
							</form.AppField>
						</StudioFormCard>
						<LightSourceCard lighting={lighting} />
					</div>
				);
			}}
		</form.Subscribe>
	);
};
