import { AtmosphereLightVariationFields } from "~/atmosphere-authoring/ui/AtmosphereLightVariationFields";
import { AtmosphereCycleTimingFields } from "~/atmosphere-authoring/ui/AtmosphereCycleTimingFields";
import { match } from "ts-pattern";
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
	color,
	onChangeFn,
}: {
	readonly label: string;
	readonly color: string;
	readonly onChangeFn: (color: string) => void;
}) => (
	<StudioValueField label={label}>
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
	onColorChangeFn,
	onIntensityChangeFn,
}: {
	readonly color: string;
	readonly intensity: number;
	readonly onColorChangeFn: (color: string) => void;
	readonly onIntensityChangeFn: (intensity: number) => void;
}) => (
	<>
		<ColorControl
			label="Color"
			color={color}
			onChangeFn={onColorChangeFn}
		/>
		<StudioNumberControl
			label="Intensity"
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
		<StudioFormSection title="Board">
			<div className="grid grid-cols-2 gap-4">
				<ColorControl
					label="Cell color A"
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
		<StudioFormSection title="Ambient light">
			<div className="grid grid-cols-2 gap-4">
				<ColorIntensityControls
					{...value.ambient}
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
		<StudioFormSection title="Light band">
			<div className="grid grid-cols-2 gap-4">
				<ColorIntensityControls
					color={value.band.color}
					intensity={value.band.intensity}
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
					description="Relative to the larger Board dimension."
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
		<StudioFormSection title="Cast shadows">
			<div className="grid grid-cols-2 gap-4">
				<ColorIntensityControls
					color={value.shadow.color}
					intensity={value.shadow.intensity}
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

/** The mode owns a complete explicit value; changing it constructs a new treatment. */
export const AtmosphereLightingFields = ({
	value,
	onChangeFn,
	error,
}: {
	readonly error?: string;
	readonly value: AtmosphereLightingSchema.Type;
	readonly onChangeFn: (lighting: AtmosphereLightingSchema.Type) => void;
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
	return (
		<div
			className="grid gap-6"
			data-ui="AtmosphereLightingFields"
		>
			{error === undefined ? null : (
				<p
					className="text-danger"
					data-ui="AtmosphereLightingError"
				>
					{error}
				</p>
			)}
			<StudioFormCard>
				<StudioValueField label="Lighting mode">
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
			</StudioFormCard>
			{match(value)
				.with(
					{
						type: "off",
					},
					() => (
						<p className="text-muted">
							This Atmosphere leaves the Board's base colors unchanged and adds no
							ambient light, light band or cast shadows.
						</p>
					),
				)
				.with(
					{
						type: "fixed",
					},
					(fixed) => (
						<>
							<AtmosphereLightVariationFields
								value={fixed.variation}
								onChangeFn={(variation) =>
									onChangeFn({
										...fixed,
										variation,
									})
								}
							/>
							<StudioFormSection title="Fixed lighting">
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
							</StudioFormSection>
							<StudioFormSection title="Fixed light position">
								<StudioFormCard>
									<div className="grid grid-cols-2 gap-4">
										<StudioNumberControl
											label="Board X"
											description="Board-relative position: 0 is left, 0.5 is center and 1 is right."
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
											description="Board-relative position: 0 is top, 0.5 is center and 1 is bottom."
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
											description="Horizontal cast-shadow lean relative to the artwork width."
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
						</>
					),
				)
				.with(
					{
						type: "cycle",
					},
					(cycle) => (
						<>
							<AtmosphereLightVariationFields
								value={cycle.variation}
								onChangeFn={(variation) =>
									onChangeFn({
										...cycle,
										variation,
									})
								}
							/>
							<AtmosphereCycleTimingFields
								value={cycle.timing}
								onChangeFn={(timing) =>
									onChangeFn({
										...cycle,
										timing,
									})
								}
							/>
							<StudioFormSection title="Sun / Day">
								<StudioFormCard>
									<LightingFrameFields
										value={cycle.day}
										onChangeFn={(day) =>
											onChangeFn({
												...cycle,
												day,
											})
										}
									/>
								</StudioFormCard>
							</StudioFormSection>
							<StudioFormSection title="Moon / Night">
								<StudioFormCard>
									<LightingFrameFields
										value={cycle.night}
										onChangeFn={(night) =>
											onChangeFn({
												...cycle,
												night,
											})
										}
									/>
								</StudioFormCard>
							</StudioFormSection>
							<StudioFormSection title="Dawn">
								<StudioFormCard>
									<div className="grid grid-cols-2 gap-4">
										<ColorIntensityControls
											{...cycle.dawn}
											onColorChangeFn={(color) =>
												onChangeFn({
													...cycle,
													dawn: {
														...cycle.dawn,
														color,
													},
												})
											}
											onIntensityChangeFn={(intensity) =>
												onChangeFn({
													...cycle,
													dawn: {
														...cycle.dawn,
														intensity,
													},
												})
											}
										/>
									</div>
								</StudioFormCard>
							</StudioFormSection>
							<StudioFormSection title="Dusk">
								<StudioFormCard>
									<div className="grid grid-cols-2 gap-4">
										<ColorIntensityControls
											{...cycle.dusk}
											onColorChangeFn={(color) =>
												onChangeFn({
													...cycle,
													dusk: {
														...cycle.dusk,
														color,
													},
												})
											}
											onIntensityChangeFn={(intensity) =>
												onChangeFn({
													...cycle,
													dusk: {
														...cycle.dusk,
														intensity,
													},
												})
											}
										/>
									</div>
								</StudioFormCard>
							</StudioFormSection>
						</>
					),
				)
				.exhaustive()}
		</div>
	);
};
