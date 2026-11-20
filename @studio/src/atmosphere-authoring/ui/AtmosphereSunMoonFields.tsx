import { PowerOff, SunMoon } from "lucide-react";
import type { ReactNode } from "react";
import { match } from "ts-pattern";
import { StudioCapabilityTransition } from "~studio/studio-control/ui/StudioCapabilityTransition";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Status } from "~/primitive/ui/Status";
import { formatLightingPercentFn } from "~studio/atmosphere-authoring/fn/formatLightingPercentFn";

/** Edits one timeline phase's Sun / Moon capability. */
export const AtmosphereSunMoonFields = ({
	value,
	onChangeFn,
	preview,
}: {
	readonly value: AtmosphereLightingFrameSchema.Type["body"];
	readonly onChangeFn: (body: AtmosphereLightingFrameSchema.Type["body"]) => void;
	readonly preview: ReactNode;
}) => (
	<StudioFormDetailPanel
		title="Sun / Moon"
		icon={SunMoon}
		selectionKey="sun-moon"
		action={
			value === undefined ? undefined : (
				<LinkButton
					data-action="disable atmosphere sun moon"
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
				data-action="open atmosphere sun moon"
				label="Sun / Moon"
				summary={match(value)
					.with(undefined, () => "Off")
					.with(
						{
							strength: 0,
						},
						() => "No shadows",
					)
					.otherwise(({ strength }) =>
						Number.isFinite(strength)
							? `${formatLightingPercentFn(strength)} strength`
							: "On",
					)}
				icon={SunMoon}
				onOpenFn={openFn}
			/>
		)}
	>
		{() => (
			<StudioCapabilityTransition enabled={value !== undefined}>
				{value === undefined ? (
					<Status
						icon={SunMoon}
						size="large"
						variant="flat"
						title="Sun / Moon disabled"
						action={
							<PrimaryButton
								data-action="enable atmosphere sun moon"
								onClick={() =>
									onChangeFn({
										strength: 0.28,
									})
								}
							>
								Enable
							</PrimaryButton>
						}
					/>
				) : (
					<div className="grid grid-cols-2 gap-4">
						<StudioNumberControl
							label="Strength"
							description="Controls celestial shadow opacity and Material lighting. The game clock moves the Sun and Moon continuously."
							min={0}
							max={1}
							step={0.05}
							value={value.strength}
							onChangeFn={(strength) =>
								onChangeFn({
									...value,
									strength,
								})
							}
						/>
						<div className="col-span-2 min-w-0">{preview}</div>
					</div>
				)}
			</StudioCapabilityTransition>
		)}
	</StudioFormDetailPanel>
);
