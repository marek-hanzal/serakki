import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import { MaterialSelector } from "~/material-authoring/ui/MaterialSelector";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { Eye, EyeOff } from "lucide-react";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";

/** Edits exactly one phase or lighting mode's background appearance. */
export const AtmosphereBackgroundFields = ({
	value,
	onChangeFn,
}: {
	readonly value?: AtmosphereBackgroundSchema.Type;
	readonly onChangeFn: (background: AtmosphereBackgroundSchema.Type) => void;
}) => {
	const background: AtmosphereBackgroundSchema.Type = value ?? {
		visible: false,
		scale: 2,
		bloom: 1,
		illumination: {
			color: "#FFFFFF",
			intensity: 0.65,
		},
		maxBrightness: 0.9,
		saturation: 1,
	};
	const editFn = (patch: Partial<AtmosphereBackgroundSchema.Type>) =>
		onChangeFn({
			...background,
			...patch,
		});
	return (
		<StudioFormSection
			title="Background"
			variant="secondary"
			description="The surroundings behind Board edges and mask holes, authored independently for this phase or mode."
		>
			<div
				className="grid min-w-0 gap-5"
				data-ui="AtmosphereBackgroundFields"
			>
				<StudioChoiceControl
					label="Background visibility"
					description="Independent of Board and Item light."
					value={background.visible ? "visible" : "hidden"}
					onChangeFn={(choice) =>
						editFn({
							visible: choice === "visible",
						})
					}
					options={[
						{
							value: "visible",
							label: "Visible",
							icon: Eye,
							description:
								"Show the background appearance, including its stars and Glow.",
						},
						{
							value: "hidden",
							label: "Hidden",
							icon: EyeOff,
							description: "Blend the entire background appearance to black.",
						},
					]}
				/>
				<StudioValueField
					label="Background color"
					description="Material transparency reveals this color. An omitted color uses black."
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
				<MaterialSelector
					label="Background Material"
					optional
					value={background.materialUid ?? ""}
					onChangeFn={(materialUid) =>
						editFn({
							materialUid: materialUid || undefined,
						})
					}
					description="Automatically repeats the actual Material with its surface maps, emission and Glow. Clear to keep only the color."
				/>
				<StudioNumberControl
					label="Scale"
					description="0.5–16 Board cells at zoom 1. Aspect ratio stays intact and repeat is automatic. Pan and zoom below show the quarter-depth parallax."
					value={background.scale}
					min={0.5}
					max={16}
					step={0.1}
					onChangeFn={(scale) =>
						editFn({
							scale,
						})
					}
				/>
				<div className="grid grid-cols-2 gap-4">
					<StudioNumberControl
						label="Bloom"
						description="Multiplies this phase's existing Material halos: 0 off, 1 unchanged, up to 4. Direct Emissive and Glow remain visible; Material owns their maps, tint and halo radius."
						value={background.bloom}
						min={0}
						max={4}
						step={0.05}
						onChangeFn={(bloom) =>
							editFn({
								bloom,
							})
						}
					/>
					<StudioValueField
						label="Material light color"
						description="Background-only fill and a soft periodic material light field; no Item lamps or shadows."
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
					<StudioNumberControl
						label="Material light"
						value={background.illumination.intensity}
						min={0}
						max={1}
						step={0.01}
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
						value={background.maxBrightness}
						min={0}
						max={1}
						step={0.01}
						onChangeFn={(maxBrightness) =>
							editFn({
								maxBrightness,
							})
						}
					/>
					<StudioNumberControl
						label="Material saturation"
						value={background.saturation}
						min={0}
						max={2}
						step={0.05}
						onChangeFn={(saturation) =>
							editFn({
								saturation,
							})
						}
					/>
				</div>
			</div>
		</StudioFormSection>
	);
};
