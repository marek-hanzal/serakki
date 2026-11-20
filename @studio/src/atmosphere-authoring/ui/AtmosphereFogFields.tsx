import type { z } from "zod";
import { CloudFog, PowerOff } from "lucide-react";
import type { ReactNode } from "react";
import { match } from "ts-pattern";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import type { AtmosphereFogSchema } from "~/atmosphere/schema/AtmosphereFogSchema";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";

/** Edits one timeline phase's ground fog capability. */
export const AtmosphereFogFields = ({
	value: fog,
	onChangeFn,
	preview,
}: {
	readonly value?: z.infer<typeof AtmosphereFogSchema>;
	readonly onChangeFn: (fog: z.infer<typeof AtmosphereFogSchema> | undefined) => void;
	readonly preview: ReactNode;
}) => (
	<StudioFormDetailPanel
		title="Ground fog"
		icon={CloudFog}
		selectionKey="ground-fog"
		action={
			fog === undefined ? undefined : (
				<LinkButton
					data-action="disable atmosphere ground fog"
					className="inline-flex items-center gap-1.5"
					onClick={() => onChangeFn(undefined)}
				>
					<PowerOff className="size-4" />
					Disable
				</LinkButton>
			)
		}
		triggerFn={(openFn) => (
			<StudioPanelOpenButton
				data-action="open atmosphere ground fog"
				label="Ground fog"
				summary={match(fog)
					.with(undefined, () => "Off")
					.with(
						{
							density: 0,
						},
						() => "No fog",
					)
					.otherwise(({ density }) =>
						Number.isFinite(density) ? `Density ${density}` : "On",
					)}
				icon={CloudFog}
				onOpenFn={openFn}
			/>
		)}
	>
		{() => (
			<StudioCapabilityTransition enabled={fog !== undefined}>
				{fog === undefined ? (
					<Status
						icon={CloudFog}
						size="large"
						variant="flat"
						title="Ground fog disabled"
						action={
							<PrimaryButton
								data-action="enable atmosphere ground fog"
								onClick={() =>
									onChangeFn({
										ambientColor: "#D9E4EC",
										density: 0.2,
										height: 0.6,
									})
								}
							>
								Enable
							</PrimaryButton>
						}
					/>
				) : (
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
						<div className="col-span-3 min-w-0">{preview}</div>
					</div>
				)}
			</StudioCapabilityTransition>
		)}
	</StudioFormDetailPanel>
);
