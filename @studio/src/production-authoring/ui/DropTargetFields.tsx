import type { z } from "zod";
import { Target } from "lucide-react";
import { useContext } from "react";
import { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";

/** Drop target coordinates open in their own detail panel when the form provides panels. */
export const DropTargetFields = ({
	path,
	target,
	onChangeFn,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly target: z.infer<typeof DropTargetSchema>;
	readonly onChangeFn: (target: z.infer<typeof DropTargetSchema>) => void;
}) => {
	const project = useStudioProject();
	const panels = useContext(StudioFormPanelsContext);
	const { issues, focus } = useFormValidation(path);
	const fields = (
		<>
			<SpaceSelector
				spaces={project.config.spaces}
				value={target.spaceUid}
				error={readStudioFormValidationErrorFn(issues, "spaceUid")}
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
						field={DropTargetSchema.shape[axis]}
						value={target[axis]}
						clearLabel="Clear"
						error={readStudioFormValidationErrorFn(issues, axis)}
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
			focusAttempt={focus?.attempt}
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
