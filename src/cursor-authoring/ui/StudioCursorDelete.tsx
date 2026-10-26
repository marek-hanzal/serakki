import { CursorSlotLabels } from "~/game-config/constant/CursorSlotLabels";
import { createClientOnlyFn } from "@tanstack/react-start";
import { RotateCcw } from "lucide-react";
import { StudioFormError } from "~/authoring-session/ui/StudioFormError";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { StudioCursorSections } from "~/cursor-authoring/ui/StudioCursorSections";
import { useStudioCursorDeleteController } from "~/cursor-authoring/ui/useStudioCursorDeleteController";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";

/** The standard Delete section explains unbinding before restoring the application default. */
export const StudioCursorDelete = createClientOnlyFn(
	(props: useStudioCursorDeleteController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioCursorDeleteController(props);
		return (
			<StudioSectionPage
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
							<h1 className="truncate text-xl font-semibold">
								{CursorSlotLabels[props.cursorId]}
							</h1>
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
					className="mx-auto grid w-3/4 gap-6"
				>
					<StudioFormError error={controller.error} />
					<Status
						dataUi="StudioCursorDeleteState"
						size="large"
						variant="flat"
						icon={RotateCcw}
						title="Restore the built-in cursor"
						description={
							controller.assigned
								? "This clears the assigned Artwork and custom hotspot. The built-in cursor will be used. The Artwork stays in your library."
								: "The built-in cursor is already in use."
						}
						action={
							controller.assigned ? (
								<DangerButton
									data-action="delete custom cursor"
									data-ui="StudioCursorDeleteConfirm"
									disabled={controller.pending || !navigation.enabled}
									cursorIntent={controller.pending ? "progress" : undefined}
									onClick={() => void controller.clearFn()}
								>
									Delete custom cursor
								</DangerButton>
							) : undefined
						}
					/>
				</section>
			</StudioSectionPage>
		);
	},
);
