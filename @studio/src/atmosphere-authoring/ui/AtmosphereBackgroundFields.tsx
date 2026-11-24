import { AtmosphereBackgroundModeEnumSchema } from "~/atmosphere/schema/AtmosphereBackgroundModeEnumSchema";
import { Button } from "~/primitive/ui/Button";
import { AtmosphereCapabilityPanel } from "~studio/atmosphere-authoring/ui/AtmosphereCapabilityPanel";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import { AtmosphereAmbientSchema } from "~/atmosphere/schema/AtmosphereAmbientSchema";
import { Image } from "lucide-react";
import { MaterialSelector } from "~studio/material-authoring/ui/MaterialSelector";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";

const defaultBackground = {
	visible: true,
	mode: "normal",
	scale: 2,
	bloom: 1,
	illumination: {
		color: "#FFFFFF",
		intensity: 0.65,
	},
	maxBrightness: 0.9,
	saturation: 1,
} satisfies AtmosphereBackgroundSchema.Type;

/** Edits one timeline phase's background appearance. */
export const AtmosphereBackgroundFields = ({
	value,
	onChangeFn,
}: {
	readonly value?: AtmosphereBackgroundSchema.Type;
	readonly onChangeFn: (background: AtmosphereBackgroundSchema.Type | undefined) => void;
}) => {
	const { config } = useStudioProject();
	const shown = value?.visible === true ? value : undefined;
	const material =
		shown?.materialUid === undefined
			? undefined
			: readArtworkMaterialFn({
					materials: config.materials,
					uid: shown.materialUid,
				});
	const hasBloom = [
		material?.baked?.bloom === undefined ? undefined : material.emissive,
		material?.baked?.glowBloom === undefined ? undefined : material.glow,
	].some(
		(channel) =>
			channel !== undefined &&
			channel.intensity > 0 &&
			channel.bloom.intensity > 0 &&
			channel.bloom.radius > 0,
	);
	return (
		<AtmosphereCapabilityPanel
			title="Background"
			icon={Image}
			summary={
				shown === undefined
					? "Off"
					: (material?.title ??
						(shown.materialUid === undefined ? "Solid color" : "Material missing"))
			}
			value={shown}
			onEnableFn={() => onChangeFn(defaultBackground)}
			onDisableFn={() => onChangeFn(undefined)}
		>
			{(background) => {
				const editFn = (patch: Partial<AtmosphereBackgroundSchema.Type>) =>
					onChangeFn({
						...background,
						...patch,
					});
				return (
					<div
						className="grid min-w-0 gap-5"
						data-ui="AtmosphereBackgroundFields"
					>
						<StudioValueField
							label="Background color"
							field={AtmosphereBackgroundSchema.shape.color}
						>
							<input
								type="color"
								title="Choose background color"
								value={background.color ?? "#000000"}
								className={`${StudioInputClassName} cursor-pointer p-1`}
								onChange={(event) =>
									editFn({
										color: event.currentTarget.value.toUpperCase(),
									})
								}
							/>
						</StudioValueField>
						<div className="grid gap-4">
							<div className="min-w-0 only:col-span-2">
								<MaterialSelector
									label="Background Material"
									optional
									value={background.materialUid ?? 0}
									onChangeFn={(materialUid) =>
										editFn({
											materialUid: materialUid || undefined,
										})
									}
									field={AtmosphereBackgroundSchema.shape.materialUid}
								/>
							</div>
							{material === undefined ? null : (
								<StudioValueField
									as="div"
									label="Mode"
									field={AtmosphereBackgroundSchema.shape.mode}
								>
									<div className="flex gap-2">
										{AtmosphereBackgroundModeEnumSchema.options.map((mode) => (
											<Button
												key={mode}
												data-action={`set background mode ${mode}`}
												{...readDataUiFn({
													dataUi: "AtmosphereBackgroundMode",
													state: {
														selected: background.mode === mode,
													},
												})}
												className="flex-1 data-[ui-selected=true]:border-accent data-[ui-selected=true]:text-accent"
												onClick={() =>
													editFn({
														mode,
													})
												}
											>
												{mode === "normal" ? "Normal" : "Repeat"}
											</Button>
										))}
									</div>
								</StudioValueField>
							)}
							{material === undefined ? null : (
								<StudioNumberControl
									label="Scale"
									field={AtmosphereBackgroundSchema.shape.scale}
									value={background.scale}
									step={0.05}
									onChangeFn={(scale) =>
										editFn({
											scale,
										})
									}
								/>
							)}
						</div>
						{material === undefined ? null : (
							<div className="grid grid-cols-2 gap-4">
								<div className="col-span-2 min-w-0">
									<StudioValueField
										label="Material light color"
										field={AtmosphereAmbientSchema.shape.color}
									>
										<input
											type="color"
											title="Choose background illumination color"
											value={background.illumination.color}
											className={`${StudioInputClassName} cursor-pointer p-1`}
											onChange={(event) =>
												editFn({
													illumination: {
														...background.illumination,
														color: event.currentTarget.value.toUpperCase(),
													},
												})
											}
										/>
									</StudioValueField>
								</div>
								<StudioNumberControl
									label="Material light intensity"
									field={AtmosphereAmbientSchema.shape.intensity}
									value={background.illumination.intensity}
									step={0.05}
									onChangeFn={(intensity) =>
										editFn({
											illumination: {
												...background.illumination,
												intensity,
											},
										})
									}
								/>
								<StudioNumberControl
									label="Material brightness limit"
									field={AtmosphereBackgroundSchema.shape.maxBrightness}
									value={background.maxBrightness}
									step={0.05}
									onChangeFn={(maxBrightness) =>
										editFn({
											maxBrightness,
										})
									}
								/>
								<StudioNumberControl
									label="Material saturation"
									field={AtmosphereBackgroundSchema.shape.saturation}
									value={background.saturation}
									step={0.05}
									onChangeFn={(saturation) =>
										editFn({
											saturation,
										})
									}
								/>
								{hasBloom ? (
									<StudioNumberControl
										label="Bloom"
										field={AtmosphereBackgroundSchema.shape.bloom}
										value={background.bloom}
										step={0.05}
										onChangeFn={(bloom) =>
											editFn({
												bloom,
											})
										}
									/>
								) : null}
							</div>
						)}
					</div>
				);
			}}
		</AtmosphereCapabilityPanel>
	);
};
