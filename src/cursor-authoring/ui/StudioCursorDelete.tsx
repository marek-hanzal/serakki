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
import { useTranslator } from "~/translation/ui/useTranslator";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";

/** The standard Delete section explains unbinding before restoring the application default. */
export const StudioCursorDelete = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const translator = useTranslator();
	const navigation = useStudioShellNavigation();
	const controller = useStudioCursorDeleteController();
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
							{translator.textFn("Default cursor")}
						</h1>
					}
				/>
			}
			secondaryNavigation={<StudioCursorSections disabled={controller.pending} />}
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
					title={translator.textFn("Restore the built-in cursor")}
					description={translator.textFn(
						controller.assigned
							? "This clears the assigned Artwork and custom hotspot. The built-in cursor will be used. The Artwork stays in your library."
							: "The built-in cursor is already in use.",
					)}
					action={
						controller.assigned ? (
							<DangerButton
								data-action="delete custom cursor"
								data-ui="StudioCursorDeleteConfirm"
								disabled={controller.pending || !navigation.enabled}
								cursorIntent={controller.pending ? "progress" : undefined}
								onClick={() => void controller.clearFn()}
							>
								{translator.textFn("Delete custom cursor")}
							</DangerButton>
						) : undefined
					}
				/>
			</section>
		</StudioSectionPage>
	);
});
