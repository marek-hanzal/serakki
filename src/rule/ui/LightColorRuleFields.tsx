import { useEffect, useRef, useState } from "react";
import { match } from "ts-pattern";
import { compareLightColorFn } from "~/lighting/fn/compareLightColorFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { LightColorToleranceScale } from "~/rule/constant/LightColorToleranceScale";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";

type ColorRule = Extract<
	RuleSchema.Type,
	{
		type: "light-color";
	}
>;

const readHueFn = (color: number): number => {
	const red = (color >> 16) & 255;
	const green = (color >> 8) & 255;
	const blue = color & 255;
	const high = Math.max(red, green, blue);
	const range = high - Math.min(red, green, blue);
	if (range === 0) return 0;
	const sector = match(high)
		.with(red, () => (green - blue) / range)
		.with(green, () => (blue - red) / range + 2)
		.otherwise(() => (red - green) / range + 4);
	return (sector * 60 + 360) % 360;
};

/** Conventional encoded-RGB HSV slice; it supplies samples, never a second Rule evaluator. */
const readSliceColorFn = (hue: number, saturation: number, value: number): number => {
	const channelFn = (offset: number) => {
		const phase = (offset + hue / 60) % 6;
		return Math.round(
			255 * value * (1 - saturation * Math.max(0, Math.min(phase, 4 - phase, 1))),
		);
	};
	return (channelFn(5) << 16) | (channelFn(3) << 8) | channelFn(1);
};

const readSamplesFn = (rule: ColorRule) => {
	const target = readLightRadianceFn({
		color: Number.parseInt(rule.color.slice(1), 16),
		intensity: 1,
	});
	const peak = Math.max(target.red, target.green, target.blue);
	const start =
		peak === 0
			? target
			: {
					red: target.red / peak,
					green: target.green / peak,
					blue: target.blue / peak,
				};
	const anchor =
		peak === 0
			? {
					red: 1,
					green: 1,
					blue: 1,
				}
			: {
					red: start.red === 1 || start.red < 0.5 ? 1 : 0,
					green: (start.green === 1 && start.red !== 1) || start.green < 0.5 ? 1 : 0,
					blue:
						(start.blue === 1 && start.red !== 1 && start.green !== 1) ||
						start.blue < 0.5
							? 1
							: 0,
				};
	const reach = Math.hypot(
		anchor.red - start.red,
		anchor.green - start.green,
		anchor.blue - start.blue,
	);
	const samples: {
		label: string;
		total: LightRadiance;
	}[] = [
		{
			label: "Target",
			total: start,
		},
	];
	// Black is an isolated point in normalized color space; there is no invented continuous path out of zero.
	if (peak !== 0 && reach > 0) {
		for (const [label, distance] of [
			[
				"Nearby",
				rule.tolerance * 0.5,
			],
			[
				"Boundary probe",
				rule.tolerance,
			],
			[
				"Just outside ×1.01",
				rule.tolerance * 1.01 + (rule.tolerance === 0 ? 0.001 : 0),
			],
			[
				"Just outside ×1.05",
				rule.tolerance * 1.05 + (rule.tolerance === 0 ? 0.005 : 0),
			],
			[
				"Just outside ×1.1",
				rule.tolerance * 1.1 + (rule.tolerance === 0 ? 0.01 : 0),
			],
		] as const) {
			if (distance > reach) continue;
			const fraction = distance / reach;
			samples.push({
				label,
				total: {
					red: start.red + fraction * (anchor.red - start.red),
					green: start.green + fraction * (anchor.green - start.green),
					blue: start.blue + fraction * (anchor.blue - start.blue),
				},
			});
		}
	}
	if (peak === 0 || rule.tolerance >= reach)
		samples.push({
			label: "Other color",
			total: anchor,
		});
	return samples.map((sample) => ({
		...sample,
		...compareLightColorFn({
			...rule,
			total: sample.total,
		}),
	}));
};

const LightColorSlice = ({ rule }: { readonly rule: ColorRule }) => {
	const [hue, setHue] = useState(() => readHueFn(Number.parseInt(rule.color.slice(1), 16)));
	const canvasRef = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		setHue(readHueFn(Number.parseInt(rule.color.slice(1), 16)));
	}, [
		rule.color,
	]);
	useEffect(() => {
		const canvas = canvasRef.current;
		const context = canvas?.getContext("2d");
		if (canvas === null || context === null || context === undefined) return;
		const pixels = context.createImageData(canvas.width, canvas.height);
		for (let y = 0; y < canvas.height; y++) {
			for (let x = 0; x < canvas.width; x++) {
				const color = readSliceColorFn(
					hue,
					x / (canvas.width - 1),
					1 - y / (canvas.height - 1),
				);
				const total = readLightRadianceFn({
					color,
					intensity: 1,
				});
				const { accepted } = compareLightColorFn({
					total,
					color: rule.color,
					tolerance: rule.tolerance,
				});
				const offset = (y * canvas.width + x) * 4;
				const gain = accepted ? 1 : 0.2;
				// Hatching keeps the accepted mask visible even on black and near-black samples.
				const hatch = accepted && (x + y) % 12 < 2 ? 0.6 : 0;
				pixels.data[offset] = ((color >> 16) & 255) * gain * (1 - hatch) + 255 * hatch;
				pixels.data[offset + 1] = ((color >> 8) & 255) * gain * (1 - hatch) + 255 * hatch;
				pixels.data[offset + 2] = (color & 255) * gain * (1 - hatch) + 255 * hatch;
				pixels.data[offset + 3] = 255;
			}
		}
		context.putImageData(pixels, 0, 0);
	}, [
		hue,
		rule.color,
		rule.tolerance,
	]);
	return (
		<div
			className="grid gap-2"
			data-ui="LightColorSlice"
		>
			<p className="text-sm font-medium text-foreground">
				Picker slice · hue {hue.toFixed(0)}°
			</p>
			<canvas
				ref={canvasRef}
				width={192}
				height={128}
				className="h-40 w-full rounded-lg border border-control-border"
			/>
			<p className="text-xs text-muted">
				Saturation → · Value ↓ · Accepted colors stay bright with white hatching; rejected
				colors are dimmed. One hue slice, not the complete color range.
			</p>
			<StudioValueField
				label="Preview hue"
				description="Changes only this slice. The target color stays unchanged."
			>
				<input
					type="range"
					min={0}
					max={359}
					step={1}
					value={hue}
					title="Preview hue"
					className="w-full accent-accent"
					onChange={(event) => setHue(event.currentTarget.valueAsNumber)}
				/>
			</StudioValueField>
		</div>
	);
};

export const LightColorRuleFields = ({
	value,
	onChangeFn,
	validationIssues,
}: {
	readonly value: ColorRule;
	readonly onChangeFn: (value: ColorRule) => void;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
}) => {
	const validColor = AtmosphereColorSchema.safeParse(value.color).success;
	const validTolerance =
		Number.isFinite(value.tolerance) && value.tolerance >= 0 && value.tolerance <= Math.sqrt(3);
	return (
		<div
			className="grid gap-4"
			data-ui="LightColorRuleFields"
		>
			<div className="grid grid-cols-[5rem_1fr_1fr] items-start gap-3">
				<StudioValueField label="Color">
					<input
						type="color"
						title="Choose light color"
						className={`${StudioInputClassName} cursor-pointer p-1`}
						value={validColor ? value.color : "#000000"}
						onChange={(event) =>
							onChangeFn({
								...value,
								color: event.currentTarget.value.toUpperCase(),
							})
						}
					/>
				</StudioValueField>
				<StudioTextControl
					label="HEX"
					name="rule-light-color"
					value={value.color}
					error={readStudioFormValidationErrorFn(validationIssues, "color")}
					onChangeFn={(color) =>
						onChangeFn({
							...value,
							color,
						})
					}
				/>
				<StudioNumberControl
					label="Tolerance (color points)"
					name="rule-light-tolerance"
					value={value.tolerance * LightColorToleranceScale}
					min={0}
					max={Math.sqrt(3) * LightColorToleranceScale}
					step={1}
					error={
						readStudioFormValidationErrorFn(validationIssues, "tolerance") === undefined
							? undefined
							: "Use 0 through 1732.05 color points."
					}
					onChangeFn={(tolerance) =>
						onChangeFn({
							...value,
							tolerance: tolerance / LightColorToleranceScale,
						})
					}
				/>
			</div>
			<StudioValueField
				label="Color tolerance"
				description="Color points: 0 = exact color; the slider's far end accepts every color. 15 points allows a small color difference. This changes color tolerance, not brightness."
			>
				<input
					type="range"
					title="Color tolerance"
					min={0}
					max={Math.sqrt(3) * LightColorToleranceScale}
					step="any"
					value={validTolerance ? value.tolerance * LightColorToleranceScale : 0}
					className="w-full accent-accent"
					onChange={(event) =>
						onChangeFn({
							...value,
							tolerance: event.currentTarget.valueAsNumber / LightColorToleranceScale,
						})
					}
				/>
			</StudioValueField>
			{validColor && validTolerance ? (
				<>
					<LightColorSlice rule={value} />
					<div
						className="grid grid-cols-3 gap-2"
						data-ui="LightColorSamples"
					>
						{readSamplesFn(value).map(({ label, total, distance, accepted }) => (
							<div
								key={label}
								className="grid gap-1 rounded-lg border border-control-border p-2 text-xs"
							>
								<span
									className="h-7 rounded border border-control-border"
									style={{
										backgroundColor: `rgb(${255 * total.red ** (1 / 2.2)} ${255 * total.green ** (1 / 2.2)} ${255 * total.blue ** (1 / 2.2)})`,
									}}
								/>
								<strong>
									{label} · {accepted ? "Accepted" : "Rejected"}
								</strong>
								<span className="text-muted">
									Distance {(distance * LightColorToleranceScale).toPrecision(6)}{" "}
									points
								</span>
							</div>
						))}
					</div>
					<p className="text-xs leading-5 text-muted">
						Samples probe one direction in color space; boundary probes report their
						actual floating-point result. Colors shown on screen are approximations. At
						a broad radius a boundary or outside sample may not exist in that direction.
						Nonzero grays match white; zero light is black. Add an Illumination Rule if
						brightness matters.
					</p>
				</>
			) : (
				<p className="text-sm text-muted">
					Enter a six-digit HEX color and a tolerance from 0 through 1732.05 color points
					to preview the accepted colors.
				</p>
			)}
		</div>
	);
};
