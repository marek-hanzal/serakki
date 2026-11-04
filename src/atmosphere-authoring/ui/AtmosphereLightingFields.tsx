import { useState } from "react";
import { AtmosphereBackgroundFields } from "~/atmosphere-authoring/ui/AtmosphereBackgroundFields";
import { AtmospherePreviews } from "~/atmosphere-authoring/ui/AtmospherePreviews";
import { readAtmospherePreviewSamplesFn } from "~/atmosphere-authoring/fn/readAtmospherePreviewSamplesFn";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { AtmosphereSweepFields } from "~/atmosphere-authoring/ui/AtmosphereSweepFields";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { SunMoon, CircleOff } from "lucide-react";
import { AtmosphereCycleTimingFields } from "~/atmosphere-authoring/ui/AtmosphereCycleTimingFields";
import { match, P } from "ts-pattern";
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
import type { AtmosphereFogSchema } from "~/atmosphere/schema/AtmosphereFogSchema";

const secondsPerGameHour = (60 * SimulationStepMs) / (1000 * advanceGameTimeFn(0));

const PhasePreview = ({
	lighting,
	phase,
}: {
	readonly lighting: AtmosphereLightingSchema.Type;
	readonly phase: Exclude<AtmosphereLightingFields.Section, "general" | "timing" | "sweep">;
}) => {
	const samples = readAtmospherePreviewSamplesFn(lighting);
	const sample = samples.find(({ label }) => label.toLowerCase() === phase) ?? samples[0];
	const [time, setTimeFn] = useState<number>();
	const previewTime = time ?? sample.time;
	return (
		<div className="sticky top-4 grid min-w-0 gap-4">
			<StudioNumberControl
				label="Preview time (game minutes)"
				description="Inspect the shared daily clock, including phase blends. Does not change authored timing or the game clock."
				value={previewTime}
				min={0}
				max={1439.9}
				step={0.1}
				onChangeFn={setTimeFn}
			/>
			<AtmospherePreviews
				lighting={lighting}
				time={previewTime}
				label={sample.label}
			/>
		</div>
	);
};

const FogFields = ({
	value,
	onChangeFn,
}: {
	readonly value?: AtmosphereFogSchema.Type;
	readonly onChangeFn: (fog: AtmosphereFogSchema.Type) => void;
}) => {
	const fog = value ?? {
		ambientColor: "#D9E4EC",
		density: 0,
		height: 0.6,
	};
	return (
		<StudioFormSection
			title="Ground mist"
			variant="secondary"
			description="Low mist lit by the current ambient and colored Item lights. Follows this phase and every atmosphere transition; Items do not shadow the mist."
		>
			<div
				className="grid grid-cols-3 gap-4"
				data-ui="AtmosphereFogFields"
			>
				<StudioValueField
					label="Ambient color"
					description="Independent fog ambient color, at the Board ambient intensity. Lamps add their own colors directly."
				>
					<input
						type="color"
						title="Choose fog color"
						value={fog.ambientColor}
						className={`${StudioInputClassName} cursor-pointer p-1`}
						onChange={(event) =>
							onChangeFn({
								...fog,
								ambientColor: event.currentTarget.value.toUpperCase(),
							})
						}
					/>
				</StudioValueField>
				<StudioNumberControl
					label="Density"
					description="Density at ground level. 0 turns the mist off."
					value={fog.density}
					min={0}
					max={2}
					step={0.01}
					onChangeFn={(density) =>
						onChangeFn({
							...fog,
							density,
						})
					}
				/>
				<StudioNumberControl
					label="Height (cells)"
					description="Density smoothly falls to zero at this height above the floor."
					value={fog.height}
					min={0.05}
					max={4}
					step={0.05}
					onChangeFn={(height) =>
						onChangeFn({
							...fog,
							height,
						})
					}
				/>
			</div>
		</StudioFormSection>
	);
};

const ambientSections = [
	{
		key: "board",
		title: "Board ambient",
		description:
			"Lights the ground beneath Items. Raise this to make the Board easier to see without brightening Item artwork. Nearby Item lights still add to the ground illumination.",
	},
	{
		key: "items",
		title: "Item ambient",
		description:
			"The baseline light on Item artwork. Keep this low for a darker room where lamps stand out, even when the Board ground has stronger ambient light. Material emission and bloom keep their own settings.",
	},
] as const;

const BoardOcclusionField = ({
	color,
	onChangeFn,
}: {
	readonly color?: string;
	readonly onChangeFn: (color: string) => void;
}) => (
	<StudioValueField
		label="Board AO"
		description="The same soft multiply contact shadow as Item AO, beneath the Board's real outline and mask holes. White turns it off. Independent of ambient light, Item lamps and Bloom; uses this phase's shared transition."
	>
		<input
			type="color"
			title="Choose Board AO color"
			value={color ?? "#FFFFFF"}
			className={`${StudioInputClassName} cursor-pointer p-1`}
			onChange={(event) => onChangeFn(event.currentTarget.value.toUpperCase())}
		/>
	</StudioValueField>
);

const LightingFrameFields = ({
	value,
	onChangeFn,
	moving = false,
	directional = true,
}: {
	readonly moving?: boolean;
	readonly directional?: boolean;
	readonly value: AtmosphereLightingFrameSchema.Type;
	readonly onChangeFn: (frame: AtmosphereLightingFrameSchema.Type) => void;
}) => (
	<div
		className="grid gap-6"
		data-ui="AtmosphereLightingFrame"
	>
		<StudioNumberControl
			label="Brightness limit"
			description="The upper brightness of lit surfaces during this phase, even when strong lamps overlap. 1 allows full brightness. The limit follows the same traveling front as the light; Bloom adds its glow afterward."
			value={value.maxBrightness}
			min={0}
			max={1}
			step={0.01}
			onChangeFn={(maxBrightness) =>
				onChangeFn({
					...value,
					maxBrightness,
				})
			}
		/>
		<StudioNumberControl
			label="Bloom"
			description="Soft glow from the lit Board and artwork. 0 turns the glow off; higher values make this phase shine more strongly."
			value={value.bloom}
			min={0}
			max={4}
			step={0.05}
			onChangeFn={(bloom) =>
				onChangeFn({
					...value,
					bloom,
				})
			}
		/>
		<StudioNumberControl
			label="Saturation"
			description="Color richness where ambient light dominates: 0 is grayscale, 1 preserves saturation, 2 is vivid. Follows the phase's traveling front and blends with nearby lamps by their light energy, without changing power or shadows."
			value={value.saturation}
			min={0}
			max={2}
			step={0.05}
			onChangeFn={(saturation) =>
				onChangeFn({
					...value,
					saturation,
				})
			}
		/>
		{ambientSections.map(({ key, title, description }) => {
			const ambient = value[key];
			return (
				<StudioFormSection
					key={key}
					title={title}
					description={description}
					variant="secondary"
				>
					<div className="grid grid-cols-2 gap-4">
						<StudioValueField
							label="Color"
							description="White preserves the surface's colors. Warm pink can suggest daylight; blue or purple can suggest night. This color applies only to the surface named above."
						>
							<input
								type="color"
								value={ambient.color}
								title={`Choose ${title.toLowerCase()} color`}
								className={`${StudioInputClassName} cursor-pointer p-1`}
								onChange={(event) =>
									onChangeFn({
										...value,
										[key]: {
											...ambient,
											color: event.currentTarget.value.toUpperCase(),
										},
									})
								}
							/>
						</StudioValueField>
						<StudioNumberControl
							label="Intensity"
							description="0 adds no ambient light to this surface; 1 supplies full-strength light. Leave room below the brightness limit if nearby lamps should make a visible difference."
							value={ambient.intensity}
							min={0}
							max={1}
							step={0.01}
							onChangeFn={(intensity) =>
								onChangeFn({
									...value,
									[key]: {
										...ambient,
										intensity,
									},
								})
							}
						/>
					</div>
				</StudioFormSection>
			);
		})}
		<AtmosphereBackgroundFields
			value={value.background}
			onChangeFn={(background) =>
				onChangeFn({
					...value,
					background,
				})
			}
		/>
		<FogFields
			value={value.fog}
			onChangeFn={(fog) =>
				onChangeFn({
					...value,
					fog,
				})
			}
		/>
		<BoardOcclusionField
			color={value.boardOcclusionColor}
			onChangeFn={(boardOcclusionColor) =>
				onChangeFn({
					...value,
					boardOcclusionColor,
				})
			}
		/>
		{directional ? (
			<StudioFormSection
				title="Sun / Moon shadows"
				variant="secondary"
				description="Global shadows combine with nearby Item shadows. In Day/Night mode, the Sun and Moon move across an arc and crossfade during dawn and dusk. Each global shadow removes only sky light; lamps fill it naturally. With this off, there is no global shadow for this phase."
			>
				<StudioChoiceControl
					label="Cast global shadows"
					value={value.body === undefined ? "disabled" : "enabled"}
					onChangeFn={(choice) =>
						onChangeFn({
							...value,
							body:
								choice === "enabled"
									? (value.body ?? {
											angle: 270,
											strength: 0.28,
										})
									: undefined,
						})
					}
					options={[
						{
							value: "enabled",
							label: "Enabled",
							icon: SunMoon,
							description:
								"Add Sun, Moon or fixed directional shadows alongside local Item shadows.",
						},
						{
							value: "disabled",
							label: "Disabled",
							icon: CircleOff,
							description:
								"Skip global shadows for this phase; local Item shadows still apply.",
						},
					]}
				/>
				{match(value)
					.with(
						{
							body: P.select(P.nonNullable),
						},
						(body) => (
							<div className="grid grid-cols-2 gap-4">
								<StudioNumberControl
									label={
										moving
											? "Arc center (degrees)"
											: "Shadow direction (degrees)"
									}
									description={
										moving
											? "The middle of the shadow’s 120-degree arc. 270 points up: the shadow travels from about ten o’clock through twelve to two, holding at noon or midnight. Timing sets when the journey happens."
											: "The direction shadows point on the Board: 0 right, 90 down, 180 left, 270 up."
									}
									min={0}
									max={360}
									step={1}
									value={body.angle}
									onChangeFn={(angle) =>
										onChangeFn({
											...value,
											body: {
												...body,
												angle,
											},
										})
									}
								/>
								<StudioNumberControl
									label="Shadow strength"
									description="How dark this global shadow becomes. Sun and Moon fade between each other at dawn and dusk; local Item shadows can remain visible alongside them."
									min={0}
									max={1}
									step={0.01}
									value={body.strength}
									onChangeFn={(strength) =>
										onChangeFn({
											...value,
											body: {
												...body,
												strength,
											},
										})
									}
								/>
							</div>
						),
					)
					.otherwise(() => null)}
			</StudioFormSection>
		) : null}
	</div>
);

export namespace AtmosphereLightingFields {
	export type Section =
		| "general"
		| "timing"
		| "day"
		| "night"
		| "dawn"
		| "noon"
		| "dusk"
		| "midnight"
		| "sweep"
		| "fixed"
		| "off";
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
				(off) => ({
					...preset.day,
					maxBrightness: off.maxBrightness,
					background: off.background,
					boardOcclusionColor: off.boardOcclusionColor,
					fog: off.fog,
				}),
			)
			.exhaustive();
		onChangeFn(
			match(type)
				.with("off", () => ({
					type: "off" as const,
					backgroundPeriod: value.backgroundPeriod,
					maxBrightness: frame.maxBrightness,
					background: frame.background,
					boardOcclusionColor: frame.boardOcclusionColor,
					fog: frame.fog,
					shadowCapacity: value.shadowCapacity,
				}))
				.with("fixed", () => ({
					type: "fixed" as const,
					backgroundPeriod: value.backgroundPeriod,
					shadowCapacity: value.shadowCapacity,
					frame,
				}))
				.with("cycle", () => ({
					...preset,
					backgroundPeriod: value.backgroundPeriod,
					shadowCapacity: value.shadowCapacity,
					day: frame,
				}))
				.exhaustive(),
		);
	};
	if (section === "general")
		return (
			<>
				<StudioValueField
					label="Lighting mode"
					description="Off supplies no ambient light. Fixed keeps the same Board and Item illumination throughout the day; Day / night cycle moves through Day, Dawn, Noon, Dusk, Night and Midnight with the game clock. Item light sources work in every mode."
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
				<StudioNumberControl
					label="Background period (seconds)"
					description="Seconds per horizontal Material repeat at normal playback speed. Smaller values move faster; 0 stops automatic drift. Shared by every phase and mode. Pause stops it and Speed up accelerates it; camera parallax remains active."
					value={(value.backgroundPeriod ?? 0) * secondsPerGameHour}
					min={0}
					max={240 * secondsPerGameHour}
					step={1}
					onChangeFn={(seconds) =>
						onChangeFn({
							...value,
							backgroundPeriod: seconds / secondsPerGameHour,
						})
					}
				/>
				<StudioNumberControl
					label="Shadow capacity"
					description="How much competing light is needed to fill local shadows. Raise this to keep shadows visible under more ambient or overlapping lamps. Lower it to let nearby lamps fill shadows sooner. Sun and Moon shadows affect only ambient light. It never changes brightness or artwork tint."
					value={value.shadowCapacity}
					min={0.05}
					max={64}
					step={0.05}
					onChangeFn={(shadowCapacity) =>
						onChangeFn({
							...value,
							shadowCapacity,
						})
					}
				/>
			</>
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
						section: "sweep",
						value: {
							type: "cycle",
						},
					},
					({ value: cycle }) => (
						<StudioFormCard>
							<AtmosphereSweepFields
								value={cycle.sweep}
								onChangeFn={(sweep) =>
									onChangeFn({
										...cycle,
										sweep,
									})
								}
							/>
						</StudioFormCard>
					),
				)
				.otherwise(() => null)}
			{match({
				section,
				value,
			})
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
						section: P.union("day", "night", "dawn", "noon", "dusk", "midnight"),
						value: {
							type: "cycle",
						},
					},
					({ section: phase, value: cycle }) => (
						<StudioFormCard>
							<div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-start gap-6">
								<LightingFrameFields
									moving={phase === "day" || phase === "night"}
									directional={phase === "day" || phase === "night"}
									value={cycle[phase]}
									onChangeFn={(frame) =>
										onChangeFn({
											...cycle,
											[phase]: frame,
										})
									}
								/>
								<PhasePreview
									key={phase}
									phase={phase}
									lighting={cycle}
								/>
							</div>
						</StudioFormCard>
					),
				)
				.with(
					{
						section: "off",
						value: {
							type: "off",
						},
					},
					({ value: off }) => (
						<StudioFormCard>
							<div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-start gap-6">
								<div className="grid min-w-0 gap-6">
									<StudioNumberControl
										label="Brightness limit"
										description="The upper brightness of surfaces lit by Item lights while ambient light is off. 0 makes lit surfaces black; 1 allows full brightness. This does not change individual light strength or reach."
										value={off.maxBrightness}
										min={0}
										max={1}
										step={0.01}
										onChangeFn={(maxBrightness) =>
											onChangeFn({
												...off,
												maxBrightness,
											})
										}
									/>

									<FogFields
										value={off.fog}
										onChangeFn={(fog) =>
											onChangeFn({
												...off,
												fog,
											})
										}
									/>
									<BoardOcclusionField
										color={off.boardOcclusionColor}
										onChangeFn={(boardOcclusionColor) =>
											onChangeFn({
												...off,
												boardOcclusionColor,
											})
										}
									/>
									<AtmosphereBackgroundFields
										value={off.background}
										onChangeFn={(background) =>
											onChangeFn({
												...off,
												background,
											})
										}
									/>
								</div>
								<PhasePreview
									key="off"
									phase="off"
									lighting={off}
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
							<div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-start gap-6">
								<LightingFrameFields
									value={fixed.frame}
									onChangeFn={(frame) =>
										onChangeFn({
											...fixed,
											frame,
										})
									}
								/>
								<PhasePreview
									key="fixed"
									phase="fixed"
									lighting={fixed}
								/>
							</div>
						</StudioFormCard>
					),
				)
				.otherwise(() => null)}
		</div>
	);
};
