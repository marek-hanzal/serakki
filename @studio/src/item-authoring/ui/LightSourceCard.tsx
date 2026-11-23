import { LightFalloffSchema } from "~/lighting/schema/LightFalloffSchema";
import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { Lightbulb, LightbulbOff } from "lucide-react";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";

interface LightSourceCardProps {
	readonly lighting: ItemLightingSchema.Type;
}

/** Authors the Item's own light source: the emission toggle, emitter fields and nearby artwork tint. */
export const LightSourceCard = ({ lighting }: LightSourceCardProps) => {
	const { updateFn, saved, validationIssues } = useFormSession();
	const changeSourceFn = (choice: "enabled" | "disabled") =>
		updateFn((current) => {
			const settings: ItemLightingSchema.Type = current.lighting ?? DefaultItemLighting;
			const { source: currentSource, ...passive } = settings;
			if (choice === "enabled")
				return {
					...current,
					lighting: {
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
					},
				};
			// Disabling a source the accepted Item never had returns to its absent Lighting.
			return {
				...current,
				lighting:
					saved.lighting === undefined &&
					equalProjectValueFn(passive, DefaultItemLighting)
						? undefined
						: passive,
			};
		});
	const editSourceFn = (change: Partial<NonNullable<ItemLightingSchema.Type["source"]>>) =>
		updateFn((current) => {
			const settings: ItemLightingSchema.Type = current.lighting ?? DefaultItemLighting;
			return settings.source === undefined
				? current
				: {
						...current,
						lighting: {
							...settings,
							source: {
								...settings.source,
								...change,
							},
						},
					};
		});
	const readErrorFn = (field: string) =>
		readStudioFormValidationErrorFn(validationIssues, "lighting", "source", field);
	const source = lighting.source;
	const sourceEnabled = source !== undefined;
	return (
		<StudioRootCard dataUi="StudioFormCard">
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
							<StudioValueField
								label="Color"
								description="The color of the light reaching nearby surfaces. This is separate from the material’s emissive color."
							>
								<input
									type="color"
									className={`${StudioInputClassName} cursor-pointer p-1`}
									value={source.color}
									onChange={(event) =>
										editSourceFn({
											color: event.currentTarget.value.toUpperCase(),
										})
									}
								/>
							</StudioValueField>
							<StudioNumberControl
								name="lighting.source.intensity"
								label="Power"
								description="Intrinsic light power from 0 to 64, before distance falloff. A candle starts at 0.18, a campfire at 2.4, a torch at 4, a large fire at 5. Nearby lights add together; the Atmosphere limits display brightness."
								min={0}
								max={64}
								step={0.05}
								value={source.intensity}
								error={readErrorFn("intensity")}
								onChangeFn={(intensity) =>
									editSourceFn({
										intensity,
									})
								}
							/>
							<StudioNumberControl
								name="lighting.source.saturation"
								label="Light saturation"
								description="Surface saturation where this source dominates: 0 removes color, 1 restores original color, 2 makes it vivid. Blends with ambient and other lights by their energy, fading with distance."
								min={0}
								max={2}
								step={0.05}
								value={source.saturation}
								error={readErrorFn("saturation")}
								onChangeFn={(saturation) =>
									editSourceFn({
										saturation,
									})
								}
							/>
							<StudioChoiceControl
								label="Falloff profile"
								description="How the light spreads between its center and outer radius."
								value={source.falloff}
								onChangeFn={(falloff) =>
									editSourceFn({
										falloff,
									})
								}
								options={LightFalloffSchema.options.map((value) => ({
									value,
									label: LightFalloffProfiles[value].title,
									description: LightFalloffProfiles[value].description,
								}))}
							/>
							<StudioNumberControl
								name="lighting.source.radius"
								label="Radius (cells)"
								description="Distance from the center where the light fades to zero. A radius of 5 reaches five cells in a circle, using the selected falloff profile."
								min={0.1}
								max={128}
								step={0.5}
								value={source.radius}
								error={readErrorFn("radius")}
								onChangeFn={(radius) =>
									editSourceFn({
										radius,
									})
								}
							/>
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
											editSourceFn({
												itemTint: {
													...source.itemTint,
													color: event.currentTarget.value.toUpperCase(),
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
										editSourceFn({
											itemTint: {
												...source.itemTint,
												strength,
											},
										})
									}
								/>
							</div>
						</div>
					</div>
				) : null}
			</StudioCapabilityTransition>
		</StudioRootCard>
	);
};
