import type { z } from "zod";
import { CloudFog } from "lucide-react";
import { match } from "ts-pattern";
import { AtmosphereFogSchema } from "~/atmosphere/schema/AtmosphereFogSchema";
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
					field={AtmosphereFogSchema.shape.ambientColor}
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
					field={AtmosphereFogSchema.shape.density}
					value={fog.density}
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
					field={AtmosphereFogSchema.shape.height}
					value={fog.height}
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
