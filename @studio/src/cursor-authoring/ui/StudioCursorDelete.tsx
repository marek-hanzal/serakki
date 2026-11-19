import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { CursorSlotLabels } from "~/game-config/constant/CursorSlotLabels";
import { createClientOnlyFn } from "@tanstack/react-start";
import { RotateCcw } from "lucide-react";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { StudioCursorSections } from "~studio/cursor-authoring/ui/StudioCursorSections";
import { useStudioCursorDeleteController } from "~studio/cursor-authoring/ui/useStudioCursorDeleteController";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

/** The standard Delete section explains unbinding before restoring the application default. */
export const StudioCursorDelete = createClientOnlyFn(
	(props: useStudioCursorDeleteController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioCursorDeleteController(props);
		return (
			<StudioSectionPage
				contentMode="viewport"
				fillContent
				contentClassName="p-3"
				header={
					<StudioSectionNavigation
						leading={
							<StudioHistoryBackButton
								from={studioEntry}
								to="./cursors"
								params={{
									projectId: project.projectId,
								}}
							/>
						}
						title={
							<StudioSectionTitle
								section="Cursor"
								name={CursorSlotLabels[props.cursorId]}
							/>
						}
					/>
				}
				secondaryNavigation={
					<StudioCursorSections
						cursorId={props.cursorId}
						disabled={controller.pending}
					/>
				}
			>
				<section
					data-ui="StudioCursorDelete"
					className="flex min-h-0 flex-1 flex-col gap-3"
				>
					<StudioFormError error={controller.error} />
					<StudioDeleteSection
						dataUi="StudioCursorDeleteSection"
						stateDataUi="StudioCursorDeleteState"
						entity="custom cursor"
						icon={RotateCcw}
						title="Restore the built-in cursor"
						description={
							controller.assigned
								? "This clears the assigned Artwork and custom hotspot. The built-in cursor will be used. The Artwork stays in your library."
								: "The built-in cursor is already in use."
						}
						confirmation={
							controller.assigned
								? {
										name: CursorSlotLabels[props.cursorId],
										title: "Restore the built-in cursor?",
										label: "Restore",
										actionDataUi: "StudioCursorDeleteConfirm",
										disabled: !navigation.enabled,
										pending: controller.pending,
										onConfirmFn: () => void controller.clearFn(),
									}
								: undefined
						}
					/>
				</section>
			</StudioSectionPage>
		);
	},
);
