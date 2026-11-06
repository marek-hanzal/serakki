import { MoveRight, PowerOff } from "lucide-react";
import { match } from "ts-pattern";
import { StudioCapabilityTransition } from "~/studio-control/ui/StudioCapabilityTransition";
import type { AtmosphereTimelineFrameSchema } from "~/atmosphere/schema/AtmosphereTimelineFrameSchema";
import { StudioFormDetailPanel } from "~/studio-control/ui/StudioFormDetailPanel";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioPanelOpenButton } from "~/studio-control/ui/StudioPanelOpenButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";

/** Edits the travelling front of the point's incoming blend. */
export const AtmosphereSweepFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereTimelineFrameSchema.Type["blend"];
	readonly onChangeFn: (blend: AtmosphereTimelineFrameSchema.Type["blend"]) => void;
}) => (
	<StudioFormDetailPanel
		title="Travelling front"
		icon={MoveRight}
		selectionKey="travelling-front"
		action={
			value.angle === null ? undefined : (
				<LinkButton
					data-action="disable atmosphere front"
					className="inline-flex items-center gap-1.5"
					onClick={() =>
						onChangeFn({
							duration: value.duration,
							angle: null,
							irregularity: 0,
						})
					}
				>
					<PowerOff className="size-4" />
					Disable
				</LinkButton>
			)
		}
		triggerFn={(openFn) => (
			<StudioPanelOpenButton
				data-action="open atmosphere front"
				label="Travelling front"
				summary={match(value.angle)
					.with(null, () => "Off · Blends evenly")
					.otherwise((angle) => (Number.isFinite(angle) ? `Angle ${angle}°` : "On"))}
				icon={MoveRight}
				onOpenFn={openFn}
			/>
		)}
	>
		{() => (
			<StudioCapabilityTransition enabled={value.angle !== null}>
				{value.angle === null ? (
					<Status
						icon={MoveRight}
						size="large"
						variant="flat"
						title="Travelling front disabled"
						action={
							<PrimaryButton
								data-action="enable atmosphere front"
								onClick={() =>
									onChangeFn({
										duration: value.duration,
										angle: 18,
										irregularity: 0,
									})
								}
							>
								Enable front
							</PrimaryButton>
						}
					/>
				) : (
					<div
						className="grid grid-cols-2 gap-4"
						data-ui="AtmosphereSweepFields"
					>
						<StudioNumberControl
							label="Travel angle (degrees)"
							description="0 travels left to right, 90 top to bottom. Intermediate angles create a diagonal front."
							value={value.angle}
							min={0}
							max={360}
							step={1}
							onChangeFn={(angle) =>
								onChangeFn({
									...value,
									angle,
								})
							}
						/>
						<StudioNumberControl
							label="Front irregularity"
							description="Bends the front into smooth uneven shapes. Zero keeps the diagonal straight."
							value={value.irregularity}
							min={0}
							max={0.5}
							step={0.05}
							onChangeFn={(irregularity) =>
								onChangeFn({
									...value,
									irregularity,
								})
							}
						/>
					</div>
				)}
			</StudioCapabilityTransition>
		)}
	</StudioFormDetailPanel>
);
