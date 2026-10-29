import type { AtmosphereLightVariationSchema } from "~/atmosphere/schema/AtmosphereLightVariationSchema";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";

/** Authors the secondary soft mask independently of the main light's position and palette. */
export const AtmosphereLightVariationFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereLightVariationSchema.Type;
	readonly onChangeFn: (variation: AtmosphereLightVariationSchema.Type) => void;
}) => (
	<StudioFormSection
		title="Light variation"
		description="A soft secondary mask breaks the light band into patches. Its seeded pattern and motion use the game clock."
	>
		<StudioFormCard>
			<div
				className="grid grid-cols-2 gap-4"
				data-ui="AtmosphereLightVariationFields"
			>
				<StudioNumberControl
					label="Pattern seed"
					description="The same seed keeps the same random patch pattern."
					value={value.seed}
					min={0}
					max={2147483647}
					step={1}
					onChangeFn={(seed) =>
						onChangeFn({
							...value,
							seed,
						})
					}
				/>
				<StudioNumberControl
					label="Patch count"
					value={value.count}
					min={1}
					max={16}
					step={1}
					onChangeFn={(count) =>
						onChangeFn({
							...value,
							count,
						})
					}
				/>
				<StudioNumberControl
					label="Minimum patch width"
					description="Relative to the larger Board dimension: 0.1 is one tenth of that span."
					value={value.width.min}
					min={0.01}
					max={2}
					step={0.01}
					onChangeFn={(min) =>
						onChangeFn({
							...value,
							width: {
								...value.width,
								min,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Maximum patch width"
					description="Each patch gets a seeded width within this range."
					value={value.width.max}
					min={0.01}
					max={2}
					step={0.01}
					onChangeFn={(max) =>
						onChangeFn({
							...value,
							width: {
								...value.width,
								max,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Minimum patch intensity"
					value={value.intensity.min}
					min={0}
					max={1}
					step={0.01}
					onChangeFn={(min) =>
						onChangeFn({
							...value,
							intensity: {
								...value.intensity,
								min,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Maximum patch intensity"
					description="Each patch gets a seeded intensity within this range."
					value={value.intensity.max}
					min={0}
					max={1}
					step={0.01}
					onChangeFn={(max) =>
						onChangeFn({
							...value,
							intensity: {
								...value.intensity,
								max,
							},
						})
					}
				/>
				<StudioNumberControl
					label="Mask strength"
					description="0 disables the secondary mask."
					value={value.strength}
					min={0}
					max={1}
					step={0.01}
					onChangeFn={(strength) =>
						onChangeFn({
							...value,
							strength,
						})
					}
				/>
				<StudioNumberControl
					label="Edge softness"
					value={value.softness}
					min={0.05}
					max={1}
					step={0.01}
					onChangeFn={(softness) =>
						onChangeFn({
							...value,
							softness,
						})
					}
				/>
				<StudioNumberControl
					label="Pattern angle (degrees)"
					value={value.angle}
					min={-180}
					max={180}
					step={1}
					onChangeFn={(angle) =>
						onChangeFn({
							...value,
							angle,
						})
					}
				/>
				<StudioNumberControl
					label="Motion cycles per game day"
					description="0 freezes the mask. Higher values move faster; each whole cycle repeats within one game day."
					value={value.cycles}
					min={0}
					max={96}
					step={1}
					onChangeFn={(cycles) =>
						onChangeFn({
							...value,
							cycles,
						})
					}
				/>
			</div>
		</StudioFormCard>
	</StudioFormSection>
);
