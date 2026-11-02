import { useState } from "react";
import { match } from "ts-pattern";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";
import { readAtmospherePreviewSamplesFn } from "~/atmosphere-authoring/fn/readAtmospherePreviewSamplesFn";
import { AtmospherePreviews } from "~/atmosphere-authoring/ui/AtmospherePreviews";
import { MaterialSelector } from "~/material-authoring/ui/MaterialSelector";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { Eye, EyeOff } from "lucide-react";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";

const phaseOptions = [
	{
		value: "dawn",
		label: "Dawn",
	},
	{
		value: "day",
		label: "Day",
	},
	{
		value: "noon",
		label: "Noon",
	},
	{
		value: "dusk",
		label: "Dusk",
	},
	{
		value: "night",
		label: "Night",
	},
	{
		value: "midnight",
		label: "Midnight",
	},
] as const;

/** The selected phase edits one appearance; preview time and camera are presentation-only. */
export const AtmosphereBackgroundFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereLightingSchema.Type;
	readonly onChangeFn: (lighting: AtmosphereLightingSchema.Type) => void;
}) => {
	const [selection, setSelectionFn] = useState<{
		phase: (typeof phaseOptions)[number]["value"];
		time?: number;
	}>({
		phase: "day",
	});
	const authored = match(value)
		.with(
			{
				type: "off",
			},
			(lighting) => lighting.background,
		)
		.with(
			{
				type: "fixed",
			},
			(lighting) => lighting.frame.background,
		)
		.with(
			{
				type: "cycle",
			},
			(lighting) => lighting[selection.phase].background,
		)
		.exhaustive();
	const background: AtmosphereBackgroundSchema.Type = authored ?? {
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
	const editFn = (patch: Partial<AtmosphereBackgroundSchema.Type>) => {
		const next = {
			...background,
			...patch,
		};
		onChangeFn(
			match(value)
				.with(
					{
						type: "off",
					},
					(lighting) => ({
						...lighting,
						background: next,
					}),
				)
				.with(
					{
						type: "fixed",
					},
					(lighting) => ({
						...lighting,
						frame: {
							...lighting.frame,
							background: next,
						},
					}),
				)
				.with(
					{
						type: "cycle",
					},
					(lighting) => ({
						...lighting,
						[selection.phase]: {
							...lighting[selection.phase],
							background: next,
						},
					}),
				)
				.exhaustive(),
		);
	};
	const samples = readAtmospherePreviewSamplesFn(value);
	const time =
		selection.time ??
		(samples.find(({ label }) => label.toLowerCase() === selection.phase) ?? samples[0]!).time;
	return (
		<StudioFormCard>
			<div
				className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-start gap-6"
				data-ui="AtmosphereBackgroundFields"
			>
				<div className="grid min-w-0 gap-5">
					<StudioNumberControl
						label="Period"
						description="Game hours per repeat, shared by all phases and lighting modes. 0 stops drift; 24 moves one tile right per day, 12 twice as fast, 48 half as fast. Pause and Speed up follow simulation time; camera parallax remains active."
						value={value.backgroundPeriod ?? 0}
						min={0}
						max={240}
						step={1}
						onChangeFn={(backgroundPeriod) =>
							onChangeFn({
								...value,
								backgroundPeriod,
							})
						}
					/>
					{value.type === "cycle" ? (
						<StudioValueField
							label="Background phase"
							description="Uses the existing phase timing and fronts. Each phase has its own complete appearance."
						>
							<StudioSelect
								label="Background phase"
								size="control"
								value={selection.phase}
								options={phaseOptions}
								onChangeFn={(phase) =>
									setSelectionFn({
										phase,
									})
								}
							/>
						</StudioValueField>
					) : null}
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
						description="0.5–16 Board cells at zoom 1; one cell is 512 pixels. Aspect ratio stays intact and repeat is automatic. Pan and zoom below show the quarter-depth parallax."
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
				<div className="sticky top-4 grid min-w-0 gap-4">
					<StudioNumberControl
						label="Preview time (game minutes)"
						description="Scrub the entire existing daily cycle, including entry and exit blends. Does not change the game clock."
						value={time}
						min={0}
						max={1439.9}
						step={0.1}
						onChangeFn={(time) =>
							setSelectionFn({
								...selection,
								time,
							})
						}
					/>
					<AtmospherePreviews
						lighting={value}
						time={time}
					/>
				</div>
			</div>
		</StudioFormCard>
	);
};
