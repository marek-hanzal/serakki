import { AtmosphereLightVariationFields } from "~/atmosphere-authoring/ui/AtmosphereLightVariationFields";
import { AtmosphereCycleTimingFields } from "~/atmosphere-authoring/ui/AtmosphereCycleTimingFields";
import { match, P } from "ts-pattern";
import { CloudOff } from "lucide-react";
import { Status } from "~/ui/ui/Status";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { AtmosphereLightingModeEnumSchema } from "~/atmosphere/schema/AtmosphereLightingModeEnumSchema";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";

const ColorControl = ({
	label,
	description,
	color,
	onChangeFn,
}: {
	readonly label: string;
	readonly description: string;
	readonly color: string;
	readonly onChangeFn: (color: string) => void;
}) => (
	<StudioValueField
		label={label}
		description={description}
	>
		<input
			type="color"
			value={color}
			title={`Choose ${label.toLowerCase()}`}
			className={`${StudioInputClassName} cursor-pointer p-1`}
			onChange={(event) => onChangeFn(event.currentTarget.value.toUpperCase())}
		/>
	</StudioValueField>
);

const ColorIntensityControls = ({
	color,
	intensity,
	colorDescription,
	intensityDescription,
	onColorChangeFn,
	onIntensityChangeFn,
}: {
	readonly color: string;
	readonly intensity: number;
	readonly colorDescription: string;
	readonly intensityDescription: string;
	readonly onColorChangeFn: (color: string) => void;
	readonly onIntensityChangeFn: (intensity: number) => void;
}) => (
	<>
		<ColorControl
			label="Color"
			description={colorDescription}
			color={color}
			onChangeFn={onColorChangeFn}
		/>
		<StudioNumberControl
			label="Intensity"
			description={intensityDescription}
			value={intensity}
			min={0}
			max={1}
			step={0.01}
			onChangeFn={onIntensityChangeFn}
		/>
	</>
);

/** Edits one complete daylight, moonlight or interior treatment without an actor-specific filter. */
const LightingFrameFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereLightingFrameSchema.Type;
	readonly onChangeFn: (frame: AtmosphereLightingFrameSchema.Type) => void;
}) => (
	<div
		className="grid gap-6"
		data-ui="AtmosphereLightingFrame"
	>
		<StudioFormSection
			title="Board"
			description="The two colors form the Board's checkerboard ground. Brightness and saturation change the ground only; Item artwork keeps its own colors beneath the lighting."
		>
			<div className="grid grid-cols-2 gap-4">
				<ColorControl
					label="Cell color A"
					description="The first of the two alternating ground colors. Choose a color that works alongside cell color B."
					color={value.board.a}
					onChangeFn={(a) =>
						onChangeFn({
							...value,
							board: {
								...value.board,
								a,
							},
						})
					}
				/>
				<ColorControl
					label="Cell color B"
					description="The second ground color. A gentle difference from cell color A keeps the grid visible without overpowering Items."
					color={value.board.b}
					onChangeFn={(b) =>
						onChangeFn({
							...value,
							board: {
								...value.board,
								b,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Brightness"
					description="How bright the ground colors are. 1 keeps their chosen brightness, 0 makes them black, and values above 1 brighten them."
					value={value.board.brightness}
					min={0}
					max={2}
					step={0.01}
					onChangeFn={(brightness) =>
						onChangeFn({
							...value,
							board: {
								...value.board,
								brightness,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Saturation"
					description="How colorful the ground is. 0 turns it gray, 1 keeps the chosen colors, and values above 1 make them more vivid."
					value={value.board.saturation}
					min={0}
					max={2}
					step={0.01}
					onChangeFn={(saturation) =>
						onChangeFn({
							...value,
							board: {
								...value.board,
								saturation,
							},
						})
					}
				/>
			</div>
		</StudioFormSection>
		<StudioFormSection
			title="Ambient light"
			description="A color wash over the ground and Item artwork. Use it to give the whole scene a mood or make it darker. Item light effects keep their own glow."
		>
			<div className="grid grid-cols-2 gap-4">
				<ColorIntensityControls
					{...value.ambient}
					colorDescription="The tint over the whole scene. Dark blue or purple can create a night mood; white leaves the colors unchanged."
					intensityDescription="How strongly the tint is applied. 0 removes this wash; 1 applies its full color."
					onColorChangeFn={(color) =>
						onChangeFn({
							...value,
							ambient: {
								...value.ambient,
								color,
							},
						})
					}
					onIntensityChangeFn={(intensity) =>
						onChangeFn({
							...value,
							ambient: {
								...value.ambient,
								intensity,
							},
						})
					}
				/>
			</div>
		</StudioFormSection>
		<StudioFormSection
			title="Light band"
			description="A broad brighter area with soft edges. It travels across the Board during Day / night cycles, or stays at the chosen Position in Fixed mode."
		>
			<div className="grid grid-cols-2 gap-4">
				<ColorIntensityControls
					color={value.band.color}
					intensity={value.band.intensity}
					colorDescription="The color of the brighter area. Use near-white for neutral daylight or a cool tint for moonlight."
					intensityDescription="How much light this area adds. 0 hides it; higher values make it brighter."
					onColorChangeFn={(color) =>
						onChangeFn({
							...value,
							band: {
								...value.band,
								color,
							},
						})
					}
					onIntensityChangeFn={(intensity) =>
						onChangeFn({
							...value,
							band: {
								...value.band,
								intensity,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Width"
					description="How broadly the light spreads across the Board. Higher values light a larger area; the size follows the Board's larger dimension."
					value={value.band.width}
					min={0.1}
					max={2}
					step={0.01}
					onChangeFn={(width) =>
						onChangeFn({
							...value,
							band: {
								...value.band,
								width,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Edge softness"
					description="How gently the light fades at its edges. Lower values give a clearer edge; higher values make a wide, soft fade."
					value={value.band.softness}
					min={0.05}
					max={1}
					step={0.01}
					onChangeFn={(softness) =>
						onChangeFn({
							...value,
							band: {
								...value.band,
								softness,
							},
						})
					}
				/>
			</div>
		</StudioFormSection>
		<StudioFormSection
			title="Cast shadows"
			description="Shadows cast by Item artwork. Their feet stay attached to the Items while the tips change direction and length with the light."
		>
			<div className="grid grid-cols-2 gap-4">
				<ColorIntensityControls
					color={value.shadow.color}
					intensity={value.shadow.intensity}
					colorDescription="The tint of the cast shadows. A dark warm or cool color can help Day and Night feel different."
					intensityDescription="How visible the shadows are. 0 hides them; higher values make them stronger."
					onColorChangeFn={(color) =>
						onChangeFn({
							...value,
							shadow: {
								...value.shadow,
								color,
							},
						})
					}
					onIntensityChangeFn={(intensity) =>
						onChangeFn({
							...value,
							shadow: {
								...value.shadow,
								intensity,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Length"
					description="How far shadows stretch from an Item's foot. 1 uses the standard length, lower values shorten it, and higher values stretch it farther."
					value={value.shadow.length}
					min={0.1}
					max={3}
					step={0.01}
					onChangeFn={(length) =>
						onChangeFn({
							...value,
							shadow: {
								...value.shadow,
								length,
							},
						})
					}
				/>
			</div>
		</StudioFormSection>
	</div>
);

export namespace AtmosphereLightingFields {
	export type Section =
		| "general"
		| "variation"
		| "timing"
		| "day"
		| "night"
		| "dawn"
		| "dusk"
		| "fixed"
		| "position";
}

/** Each section edits the same complete treatment owned by the Atmosphere draft. */
export const AtmosphereLightingFields = ({
	value,
	onChangeFn,
	section,
}: {
	readonly value: AtmosphereLightingSchema.Type;
	readonly onChangeFn: (lighting: AtmosphereLightingSchema.Type) => void;
	readonly section: AtmosphereLightingFields.Section;
}) => {
	const changeModeFn = (type: AtmosphereLightingModeEnumSchema.Type) => {
		if (type === value.type) return;
		const preset = structuredClone(DefaultAtmosphereLighting);
		const variation = value.type === "off" ? preset.variation : value.variation;
		const frame = match(value)
			.with(
				{
					type: "cycle",
				},
				(cycle) => cycle.day,
			)
			.with(
				{
					type: "fixed",
				},
				(fixed) => fixed.frame,
			)
			.with(
				{
					type: "off",
				},
				() => preset.day,
			)
			.exhaustive();
		onChangeFn(
			match(type)
				.with("off", () => ({
					type: "off" as const,
				}))
				.with("fixed", () => ({
					type: "fixed" as const,
					frame,
					variation,
					position: {
						x: 0.5,
						y: 0.5,
						angle: 0,
					},
					shadowOffset: 0,
				}))
				.with("cycle", () => ({
					...preset,
					day: frame,
					variation,
				}))
				.exhaustive(),
		);
	};
	if (section === "general")
		return (
			<StudioValueField
				label="Lighting mode"
				description="Off removes this Atmosphere's lighting. Fixed uses one mood and light position; Day / night cycle changes the look with the game clock. Switching modes replaces their specific settings."
			>
				<StudioSelect
					label="Lighting mode"
					size="control"
					value={value.type}
					onChangeFn={changeModeFn}
					options={[
						{
							label: "Off",
							value: "off",
						},
						{
							label: "Fixed",
							value: "fixed",
						},
						{
							label: "Day / night cycle",
							value: "cycle",
						},
					]}
				/>
			</StudioValueField>
		);
	if (value.type === "off")
		return (
			<Status
				dataUi="AtmosphereLightingOff"
				size="large"
				variant="flat"
				icon={CloudOff}
				title="Lighting is off"
				description="Choose Fixed or Day / night cycle in General to configure this effect."
			/>
		);
	return (
		<div
			className="grid gap-6"
			data-ui="AtmosphereLightingFields"
		>
			{match({
				section,
				value,
			})
				.with(
					{
						section: "variation",
					},
					({ value: lighting }) => (
						<AtmosphereLightVariationFields
							value={lighting.variation}
							onChangeFn={(variation) =>
								onChangeFn({
									...lighting,
									variation,
								})
							}
						/>
					),
				)
				.with(
					{
						section: "timing",
						value: {
							type: "cycle",
						},
					},
					({ value: cycle }) => (
						<AtmosphereCycleTimingFields
							value={cycle.timing}
							onChangeFn={(timing) =>
								onChangeFn({
									...cycle,
									timing,
								})
							}
						/>
					),
				)
				.with(
					{
						section: P.union("day", "night"),
						value: {
							type: "cycle",
						},
					},
					({ section: phase, value: cycle }) => (
						<StudioFormCard>
							<LightingFrameFields
								value={cycle[phase]}
								onChangeFn={(frame) =>
									onChangeFn({
										...cycle,
										[phase]: frame,
									})
								}
							/>
						</StudioFormCard>
					),
				)
				.with(
					{
						section: P.union("dawn", "dusk"),
						value: {
							type: "cycle",
						},
					},
					({ section: phase, value: cycle }) => (
						<StudioFormCard>
							<div className="grid grid-cols-2 gap-4">
								<ColorIntensityControls
									{...cycle[phase]}
									colorDescription={`The extra ${phase === "dawn" ? "sunrise" : "sunset"} color over the Board and Item artwork. Warm gold can suggest morning; pink or red can suggest evening.`}
									intensityDescription="How strong this extra color becomes during the transition. 0 hides the accent while the Day / night lighting still changes."
									onColorChangeFn={(color) =>
										onChangeFn({
											...cycle,
											[phase]: {
												...cycle[phase],
												color,
											},
										})
									}
									onIntensityChangeFn={(intensity) =>
										onChangeFn({
											...cycle,
											[phase]: {
												...cycle[phase],
												intensity,
											},
										})
									}
								/>
							</div>
						</StudioFormCard>
					),
				)
				.with(
					{
						section: "fixed",
						value: {
							type: "fixed",
						},
					},
					({ value: fixed }) => (
						<StudioFormCard>
							<LightingFrameFields
								value={fixed.frame}
								onChangeFn={(frame) =>
									onChangeFn({
										...fixed,
										frame,
									})
								}
							/>
						</StudioFormCard>
					),
				)
				.with(
					{
						section: "position",
						value: {
							type: "fixed",
						},
					},
					({ value: fixed }) => (
						<StudioFormSection
							title="Fixed light position"
							description="Place and rotate the broad brighter area for this Fixed atmosphere. Shadow lean is set separately so you can choose the direction that suits the scene."
						>
							<StudioFormCard>
								<div className="grid grid-cols-2 gap-4">
									<StudioNumberControl
										label="Board X"
										description="The light's horizontal center: 0 is the left edge, 0.5 is the middle, and 1 is the right edge. Values outside 0–1 move it beyond the Board."
										value={fixed.position.x}
										min={-1}
										max={2}
										step={0.01}
										onChangeFn={(x) =>
											onChangeFn({
												...fixed,
												position: {
													...fixed.position,
													x,
												},
											})
										}
									/>
									<StudioNumberControl
										label="Board Y"
										description="The light's vertical center: 0 is the top edge, 0.5 is the middle, and 1 is the bottom edge. Values outside 0–1 move it beyond the Board."
										value={fixed.position.y}
										min={-1}
										max={2}
										step={0.01}
										onChangeFn={(y) =>
											onChangeFn({
												...fixed,
												position: {
													...fixed.position,
													y,
												},
											})
										}
									/>
									<StudioNumberControl
										label="Angle (degrees)"
										description="Rotates the brighter band. 0° makes it vertical; 90° makes it horizontal. Try an angle between them for diagonal light."
										value={fixed.position.angle}
										min={-180}
										max={180}
										step={1}
										onChangeFn={(angle) =>
											onChangeFn({
												...fixed,
												position: {
													...fixed.position,
													angle,
												},
											})
										}
									/>
									<StudioNumberControl
										label="Shadow offset"
										description="Which way shadows lean: negative values lean left, positive values lean right, and 0 keeps them straight. Larger amounts stretch the tips farther sideways."
										value={fixed.shadowOffset}
										min={-2}
										max={2}
										step={0.01}
										onChangeFn={(shadowOffset) =>
											onChangeFn({
												...fixed,
												shadowOffset,
											})
										}
									/>
								</div>
							</StudioFormCard>
						</StudioFormSection>
					),
				)
				.otherwise(() => (
					<Status
						dataUi="AtmosphereLightingSectionUnavailable"
						size="large"
						variant="flat"
						icon={CloudOff}
						title="This section is not used by the current lighting mode"
					/>
				))}
		</div>
	);
};
