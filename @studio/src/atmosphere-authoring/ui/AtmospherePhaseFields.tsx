import type { z } from "zod";
import { Clock } from "lucide-react";
import { match } from "ts-pattern";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmospherePhaseSchema } from "~/atmosphere/schema/AtmospherePhaseSchema";
import { AtmosphereLightingFields } from "~studio/atmosphere-authoring/ui/AtmosphereLightingFields";
import { AtmospherePreview } from "~studio/atmosphere-authoring/ui/AtmospherePreview";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";

/** Edits one timeline phase; a new start re-sorts the timeline through `onTimeChangeFn`. */
export const AtmospherePhaseFields = ({
	phase,
	lighting,
	referenced,
	issues,
	createError,
	transitionFocusAttempt,
	onChangeFn,
	onTimeChangeFn,
}: {
	readonly phase: z.infer<typeof AtmospherePhaseSchema>;
	readonly lighting: AtmosphereLightingSchema.Type;
	/** Rules reference this phase, so it cannot be deleted. */
	readonly referenced: boolean;
	/** Validation issues relative to this phase. */
	readonly issues: readonly StudioFormValidationIssue[];
	readonly createError?: string;
	/** A failed Save's attempt that opens the Transition pane. */
	readonly transitionFocusAttempt?: number;
	readonly onChangeFn: (phase: z.infer<typeof AtmospherePhaseSchema>) => void;
	readonly onTimeChangeFn: (timeOfDayMs: number) => void;
}) => {
	const daily = lighting.phases.length > 1;
	const timeError = readStudioFormValidationErrorFn(issues, "timeOfDayMs");
	const blendError = readStudioFormValidationErrorFn(issues, "blend");
	return (
		<div className="grid gap-6">
			<div className={daily ? "grid grid-cols-2 gap-4" : undefined}>
				<StudioTextControl
					label="Name"
					value={phase.title}
					description={
						referenced
							? "Remove the Rules that reference this phase before deleting it."
							: undefined
					}
					error={readStudioFormValidationErrorFn(issues, "title")}
					onChangeFn={(title) =>
						onChangeFn({
							...phase,
							title,
						})
					}
				/>
				{daily ? (
					<StudioValueField
						label="Phase start"
						error={createError ?? timeError}
					>
						<StudioTimeInput
							dataUi="AtmospherePhaseTime"
							title="Phase start"
							time={phase.timeOfDayMs}
							invalid={timeError !== undefined}
							onCommitFn={(time) => {
								if (time !== phase.timeOfDayMs) onTimeChangeFn(time);
							}}
						/>
					</StudioValueField>
				) : null}
			</div>
			{daily ? (
				<StudioFormDetailPanel
					title="Transition"
					icon={Clock}
					selectionKey={phase.uid}
					focusAttempt={transitionFocusAttempt}
					triggerFn={(openFn) => (
						<StudioPanelOpenButton
							data-action="open atmosphere transition"
							label="Transition"
							summary={match(phase.blend)
								.with(
									{
										durationMs: 0,
									},
									() => "Instant change",
								)
								.otherwise(
									({ durationMs }) =>
										`${formatGameTimeFn(durationMs)} · Whole scene blend`,
								)}
							icon={Clock}
							onOpenFn={openFn}
						/>
					)}
				>
					{() => (
						<StudioValueField
							label="Transition duration"
							description="The previous and new appearances blend across the whole scene at once. The blend finishes at Phase start. Use 00:00 for an instant change."
							error={blendError}
						>
							<StudioTimeInput
								dataUi="AtmosphereBlendDuration"
								kind="duration"
								title="Transition duration"
								time={phase.blend.durationMs}
								invalid={blendError !== undefined}
								onCommitFn={(durationMs) =>
									onChangeFn({
										...phase,
										blend: {
											...phase.blend,
											durationMs,
										},
									})
								}
							/>
						</StudioValueField>
					)}
				</StudioFormDetailPanel>
			) : null}
			<AtmosphereLightingFields
				value={phase.frame}
				onChangeFn={(frame) =>
					onChangeFn({
						...phase,
						frame,
					})
				}
			/>
			<AtmospherePreview
				time={phase.timeOfDayMs}
				lighting={{
					...lighting,
					phases: [
						{
							...phase,
							title: "Preview",
						},
					],
				}}
			/>
		</div>
	);
};
