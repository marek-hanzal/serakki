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
		description="Breaks the broad light into soft patches so it feels less even. The pattern can gently change with the game clock, including in Fixed mode."
	>
		<StudioFormCard>
			<div
				className="grid gap-6"
				data-ui="AtmosphereLightVariationFields"
			>
				<StudioFormSection
					title="Pattern"
					description="Choose the arrangement and number of light patches."
					variant="secondary"
				>
					<div className="grid grid-cols-2 gap-4">
						<StudioNumberControl
							label="Pattern seed"
							description="Choose a different number to get a different patch arrangement. Keep the same number and settings to get the same look again."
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
							description="How many soft light patches are spread across the Board. Higher values make the pattern busier."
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
					</div>
				</StudioFormSection>
				<StudioFormSection
					title="Patch size"
					description="Choose the range of widths used by the patches."
					variant="secondary"
				>
					<div className="grid grid-cols-2 gap-4">
						<StudioNumberControl
							label="Minimum patch width"
							description="The narrowest a patch can be. 0.1 is one tenth of the Board's larger dimension; each patch gets a width between the minimum and maximum."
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
							description="The widest a patch can be. A bigger gap between the minimum and maximum creates a more varied mix of narrow and broad patches."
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
					</div>
				</StudioFormSection>
				<StudioFormSection
					title="Patch intensity"
					description="Choose how much of the main light remains in the faintest and strongest patches."
					variant="secondary"
				>
					<div className="grid grid-cols-2 gap-4">
						<StudioNumberControl
							label="Minimum patch intensity"
							description="How much of the main light remains in the faintest patches. 0 lets them fade out; 1 keeps the light at full strength."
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
							description="How much of the main light remains in the strongest patches. A bigger difference from the minimum makes the patches more varied."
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
					</div>
				</StudioFormSection>
				<StudioFormSection
					title="Blending"
					description="Control how strongly the pattern breaks up the light and how softly its edges fade."
					variant="secondary"
				>
					<div className="grid grid-cols-2 gap-4">
						<StudioNumberControl
							label="Mask strength"
							description="How strongly the patches break up the main light. 0 removes the patch effect; 1 applies it fully. Dawn and Dusk still color the whole Board."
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
							description="How softly each patch fades into its surroundings. Lower values make clearer edges; higher values make the light more blurred."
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
					</div>
				</StudioFormSection>
				<StudioFormSection
					title="Direction and animation"
					description="Rotate the pattern and choose how often its movement repeats."
					variant="secondary"
				>
					<div className="grid grid-cols-2 gap-4">
						<StudioNumberControl
							label="Pattern angle (degrees)"
							description="Rotates the patch arrangement across the Board. Try a diagonal angle to make the light feel less like straight strips."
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
							label="Animation repeats per game day"
							description="Number of full animation repetitions during 24 game hours, including both day and night. For example, 24 means once per game hour; 1 means once per full day and night; 0 stops the animation. Higher numbers make it faster, including in Fixed mode."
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
				</StudioFormSection>
			</div>
		</StudioFormCard>
	</StudioFormSection>
);
