import { LightFalloffSchema } from "~/lighting/schema/LightFalloffSchema";
import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { Lightbulb, LightbulbOff } from "lucide-react";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";

interface LightSourceCardProps {
	readonly lighting: ItemLightingSchema.Type;
}

/** Authors the Item's own light source: the emission toggle, emitter fields and nearby artwork tint. */
export const LightSourceCard = ({ lighting }: LightSourceCardProps) => {
	const { form } = useFormSession();
	const changeSourceFn = (choice: "enabled" | "disabled") =>
		form.setFieldValue("lighting", (current) => {
			const settings: ItemLightingSchema.Type = current ?? DefaultItemLighting;
			const { source: currentSource, ...passive } = settings;
			if (choice === "enabled")
				return {
					...passive,
					source: currentSource ?? {
						color: "#FFF0C8",
						intensity: 0.7,
						falloff: "physical",
						saturation: 1,
						radius: 5,
						itemTint: {
							color: "#FFF0C8",
							strength: 1.6,
						},
					},
				};
			// A net-zero toggle must match TanStack's pinned field shape.
			const saved = form.options.defaultValues?.lighting;
			if (saved === undefined)
				return equalProjectValueFn(passive, DefaultItemLighting) ? undefined : passive;
			return Object.hasOwn(saved, "source") && saved.source === undefined
				? {
						...passive,
						source: undefined,
					}
				: passive;
		});
	const source = lighting.source;
	const sourceEnabled = source !== undefined;
	return (
		<StudioFormCard>
			<FormSectionDivider title="Light source" />
			<StudioChoiceControl
				label="Emit light"
				description="Material emission and bloom are configured separately; they never provide this light."
				value={sourceEnabled ? "enabled" : "disabled"}
				onChangeFn={changeSourceFn}
				options={[
					{
						value: "enabled",
						label: "Enabled",
						icon: Lightbulb,
						description:
							"Light up the Board and nearby Items using the manual settings below.",
					},
					{
						value: "disabled",
						label: "Disabled",
						icon: LightbulbOff,
						description: "Emit no light onto the Board or nearby Items.",
					},
				]}
			/>
			<StudioCapabilityTransition enabled={sourceEnabled}>
				{sourceEnabled ? (
					<div className="grid gap-4">
						<div className="grid grid-cols-2 gap-4">
							<form.AppField name="lighting.source.color">
								{(field) => (
									<StudioValueField
										label="Color"
										description="The color of the light reaching nearby surfaces. This is separate from the material’s emissive color."
									>
										<input
											type="color"
											className={`${StudioInputClassName} cursor-pointer p-1`}
											value={field.state.value ?? "#FFFFFF"}
											onChange={(event) =>
												field.handleChange(
													event.currentTarget.value.toUpperCase(),
												)
											}
											onBlur={field.handleBlur}
										/>
									</StudioValueField>
								)}
							</form.AppField>
							<form.AppField name="lighting.source.intensity">
								{(field) => (
									<StudioNumberControl
										name={field.name}
										label="Power"
										description="Intrinsic light power from 0 to 64, before distance falloff. A candle starts at 0.18, a campfire at 2.4, a torch at 4, a large fire at 5. Nearby lights add together; the Atmosphere limits display brightness."
										min={0}
										max={64}
										step={0.05}
										value={field.state.value ?? Number.NaN}
										error={readStudioFieldErrorFn(field.state.meta.errors)}
										onBlurFn={field.handleBlur}
										onChangeFn={field.handleChange}
									/>
								)}
							</form.AppField>
							<form.AppField name="lighting.source.saturation">
								{(field) => (
									<StudioNumberControl
										name={field.name}
										label="Light saturation"
										description="Surface saturation where this source dominates: 0 removes color, 1 restores original color, 2 makes it vivid. Blends with ambient and other lights by their energy, fading with distance."
										min={0}
										max={2}
										step={0.05}
										value={field.state.value ?? Number.NaN}
										error={readStudioFieldErrorFn(field.state.meta.errors)}
										onBlurFn={field.handleBlur}
										onChangeFn={field.handleChange}
									/>
								)}
							</form.AppField>
							<StudioChoiceControl
								label="Falloff profile"
								description="How the light spreads between its center and outer radius."
								value={source.falloff}
								onChangeFn={(falloff) =>
									form.setFieldValue("lighting", {
										...lighting,
										source: {
											...source,
											falloff,
										},
									})
								}
								options={LightFalloffSchema.options.map((value) => ({
									value,
									label: LightFalloffProfiles[value].title,
									description: LightFalloffProfiles[value].description,
								}))}
							/>
							<form.AppField name="lighting.source.radius">
								{(field) => (
									<StudioNumberControl
										name={field.name}
										label="Radius (cells)"
										description="Distance from the center where the light fades to zero. A radius of 5 reaches five cells in a circle, using the selected falloff profile."
										min={0.1}
										max={128}
										step={0.5}
										value={field.state.value ?? Number.NaN}
										error={readStudioFieldErrorFn(field.state.meta.errors)}
										onBlurFn={field.handleBlur}
										onChangeFn={field.handleChange}
									/>
								)}
							</form.AppField>
						</div>
						<div className="grid gap-4">
							<FormSectionDivider title="Nearby Item artwork" />
							<div className="grid grid-cols-2 gap-4">
								<StudioValueField
									label="Tint"
									description="How this light colors nearby pictures. The contribution fades with distance and adds to other lights and Item ambient."
								>
									<input
										type="color"
										className={`${StudioInputClassName} cursor-pointer p-1`}
										value={source.itemTint.color}
										onChange={(event) =>
											form.setFieldValue("lighting", {
												...lighting,
												source: {
													...source,
													itemTint: {
														...source.itemTint,
														color: event.currentTarget.value.toUpperCase(),
													},
												},
											})
										}
									/>
								</StudioValueField>
								<StudioNumberControl
									label="Artwork response"
									description="0 adds no light to nearby artwork; 1 follows source power. This multiplier affects pictures only. Use Power to brighten the surroundings."
									min={0}
									max={4}
									step={0.05}
									value={source.itemTint.strength}
									onChangeFn={(strength) =>
										form.setFieldValue("lighting", {
											...lighting,
											source: {
												...source,
												itemTint: {
													...source.itemTint,
													strength,
												},
											},
										})
									}
								/>
							</div>
						</div>
					</div>
				) : null}
			</StudioCapabilityTransition>
		</StudioFormCard>
	);
};
