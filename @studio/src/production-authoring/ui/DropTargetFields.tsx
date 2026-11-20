import type { z } from "zod";
import { Target } from "lucide-react";
import { useContext } from "react";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readFormValuePathFn } from "~studio/item-authoring/fn/readFormValuePathFn";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";

/** Drop target coordinates open in their own detail panel when the form provides panels. */
export const DropTargetFields = ({
	target,
	issues,
	onChangeFn,
}: {
	readonly target: z.infer<typeof DropTargetSchema>;
	readonly issues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (target: z.infer<typeof DropTargetSchema>) => void;
}) => {
	const project = useStudioProject();
	const panels = useContext(StudioFormPanelsContext);
	const { values, validationIssues, submissionAttempts } = useLineAuthoring();
	const path = readFormValuePathFn(values, target);
	const firstIssue = validationIssues[0];
	const focusAttempt =
		firstIssue !== undefined && path?.every((part, index) => firstIssue.path[index] === part)
			? submissionAttempts
			: undefined;
	const fields = (
		<>
			<SpaceSelector
				spaces={project.config.spaces}
				value={target.spaceUid}
				error={readStudioFormValidationErrorFn(issues, "target", "spaceUid")}
				onChangeFn={(spaceUid) =>
					onChangeFn({
						...target,
						spaceUid,
					})
				}
			/>
			<div
				className="grid grid-cols-2 gap-4"
				data-ui="OutcomeDropOriginFields"
			>
				{(
					[
						"x",
						"y",
					] as const
				).map((axis) => (
					<StudioNumberControl
						key={axis}
						label={`Drop origin ${axis.toUpperCase()}`}
						min={0}
						value={target[axis]}
						clearLabel="Clear"
						error={readStudioFormValidationErrorFn(issues, "target", axis)}
						onChangeFn={(coordinate) =>
							onChangeFn({
								...target,
								[axis]: coordinate,
							})
						}
					/>
				))}
			</div>
		</>
	);
	if (panels === undefined) return fields;
	return (
		<StudioFormDetailPanel
			title="Target settings"
			icon={Target}
			selectionKey={`drop-target:${target.type}`}
			focusAttempt={focusAttempt}
			triggerFn={(openFn) => (
				<StudioPanelOpenButton
					data-action="open drop target settings"
					label="Edit target"
					icon={Target}
					onOpenFn={openFn}
				/>
			)}
		>
			{() => fields}
		</StudioFormDetailPanel>
	);
};
