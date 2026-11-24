import type { z } from "zod";
import { CloudFog } from "lucide-react";
import { match } from "ts-pattern";
import type { AtmosphereFogSchema } from "~/atmosphere/schema/AtmosphereFogSchema";
import { AtmosphereCapabilityPanel } from "~studio/atmosphere-authoring/ui/AtmosphereCapabilityPanel";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";

/** Edits one timeline phase's ground fog capability. */
export const AtmosphereFogFields = ({
	value,
	onChangeFn,
}: {
	readonly value?: z.infer<typeof AtmosphereFogSchema>;
	readonly onChangeFn: (fog: z.infer<typeof AtmosphereFogSchema> | undefined) => void;
}) => (
	<AtmosphereCapabilityPanel
		title="Ground fog"
		icon={CloudFog}
		summary={match(value)
			.with(undefined, () => "Off")
			.with(
				{
					density: 0,
				},
				() => "No fog",
			)
			.otherwise(({ density }) => (Number.isFinite(density) ? `Density ${density}` : "On"))}
		value={value}
		onEnableFn={() =>
			onChangeFn({
				ambientColor: "#D9E4EC",
				density: 0.2,
				height: 0.6,
			})
		}
		onDisableFn={() => onChangeFn(undefined)}
	>
		{(fog) => (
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
					description="Density at ground level. At 0, the fog is invisible."
					value={fog.density}
					min={0}
					max={2}
					step={0.05}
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
		)}
	</AtmosphereCapabilityPanel>
);
