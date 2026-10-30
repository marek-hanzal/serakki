import { PointLightPresets } from "~/lighting/constant/PointLightPresets";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioBooleanToggleGroup } from "~/studio-control/ui/StudioBooleanToggleGroup";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";

/** Authors illumination independently of the optional Artwork glow. */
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
							<StudioFormSectionDivider title="Shadows" />
							<StudioBooleanToggleGroup
								options={[
									{
										value: "cast shadows",
										label: "Cast shadows",
										selected: lighting.shadow,
										description:
											"This Item casts shadows when nearby lights shine on it. Turn this off for flat decorations or to simplify a busy scene. It can still receive and emit light.",
										onChangeFn: (shadow) =>
											form.setFieldValue("lighting", {
												...lighting,
												shadow,
											}),
									},
								]}
							/>
							<div className="grid grid-cols-2 gap-4">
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
							<StudioFormSectionDivider title="Contact shadow" />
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
						<StudioFormCard>
							<StudioFormSectionDivider title="Light source" />
							<StudioValueField
								label="Starting preset"
								description="Applies editable power, range and colors. The same presets are used in the lighting laboratory."
							>
								<StudioSelect
									label="Light preset"
									size="control"
									value="custom"
									options={[
										{
											label: "Custom settings",
											value: "custom",
										},
										...PointLightPresets.map((preset) => ({
											label: preset.title,
											value: preset.title,
										})),
									]}
									onChangeFn={(title) => {
										const preset = PointLightPresets.find(
											(p) => p.title === title,
										);
										if (preset !== undefined)
											form.setFieldValue("lighting", {
												...lighting,
												source: structuredClone(preset.source),
											});
									}}
								/>
							</StudioValueField>
							<StudioBooleanToggleGroup
								options={[
									{
										value: "emit light",
										label: "Emit light",
										selected: lighting.source !== undefined,
										description:
											"Lights up the Board and Items around this Item. No glow image is required: a chest can illuminate its surroundings without showing a halo.",
										onChangeFn: (enabled) =>
											form.setFieldValue("lighting", {
												...lighting,
												source: enabled
													? {
															color: "#FFF0C8",
															intensity: 0.7,
															saturation: 1,
															radius: 5,
															selfTint: {
																color: "#FFF0C8",
																strength: 1.4,
															},
															itemTint: {
																color: "#FFF0C8",
																strength: 1.6,
															},
														}
													: undefined,
											}),
									},
								]}
							/>
							{lighting.source === undefined ? null : (
								<div className="grid grid-cols-3 gap-4">
									<form.AppField name="lighting.source.color">
										{(field) => (
											<StudioValueField
												label="Color"
												description="The color of the light reaching nearby surfaces. This is separate from the tint of an Artwork glow."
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
												error={readStudioFieldErrorFn(
													field.state.meta.errors,
												)}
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
												error={readStudioFieldErrorFn(
													field.state.meta.errors,
												)}
												onBlurFn={field.handleBlur}
												onChangeFn={field.handleChange}
											/>
										)}
									</form.AppField>
									<form.AppField name="lighting.source.radius">
										{(field) => (
											<StudioNumberControl
												name={field.name}
												label="Radius (cells)"
												description="Distance from the center where the light fades to zero. A radius of 5 reaches five cells in a circle, with softened inverse-square attenuation and a smooth edge."
												min={0.1}
												max={128}
												step={0.5}
												value={field.state.value ?? Number.NaN}
												error={readStudioFieldErrorFn(
													field.state.meta.errors,
												)}
												onBlurFn={field.handleBlur}
												onChangeFn={field.handleChange}
											/>
										)}
									</form.AppField>
								</div>
							)}
							{lighting.source === undefined
								? null
								: (
										[
											{
												key: "selfTint",
												title: "Source artwork",
												description:
													"How this light brightens its own picture. This does not change the light reaching the Board or other Items.",
											},
											{
												key: "itemTint",
												title: "Nearby Item artwork",
												description:
													"How this light colors and brightens nearby pictures. The effect fades smoothly with distance and adds to other lights and Item ambient.",
											},
										] as const
									).map(({ key, title, description }) => {
										const source = lighting.source;
										if (source === undefined) return null;
										const tint = source[key];
										return (
											<div
												key={key}
												className="grid gap-4"
											>
												<StudioFormSectionDivider title={title} />
												<div className="grid grid-cols-2 gap-4">
													<StudioValueField
														label="Tint"
														description={description}
													>
														<input
															type="color"
															className={`${StudioInputClassName} cursor-pointer p-1`}
															value={tint.color}
															onChange={(event) =>
																form.setFieldValue("lighting", {
																	...lighting,
																	source: {
																		...source,
																		[key]: {
																			...tint,
																			color: event.currentTarget.value.toUpperCase(),
																		},
																	},
																})
															}
														/>
													</StudioValueField>
													<StudioNumberControl
														label="Artwork response"
														description="0 adds no light to this artwork; 1 follows source power. This multiplier affects pictures only. Use Power to brighten the surroundings and Atmosphere saturation to adjust color richness. The brightness limit preserves the picture's shading."
														min={0}
														max={4}
														step={0.05}
														value={tint.strength}
														onChangeFn={(strength) =>
															form.setFieldValue("lighting", {
																...lighting,
																source: {
																	...source,
																	[key]: {
																		...tint,
																		strength,
																	},
																},
															})
														}
													/>
												</div>
											</div>
										);
									})}
						</StudioFormCard>
					</div>
				);
			}}
		</form.Subscribe>
	);
};
