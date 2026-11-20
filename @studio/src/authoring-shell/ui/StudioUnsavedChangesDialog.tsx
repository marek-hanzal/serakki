import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { Markdown } from "~/primitive/ui/Markdown";

import { Save, Trash2, X } from "lucide-react";
import { useSyncExternalStore } from "react";

import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";
import { Button } from "~/primitive/ui/Button";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { useStudioUnsavedChangesDialogController } from "./useStudioUnsavedChangesDialogController";

interface StudioUnsavedChangesPromptProps extends useStudioUnsavedChangesDialogController.Props {}

const StudioUnsavedChangesPrompt = ({ state }: StudioUnsavedChangesPromptProps) => {
	const controller = useStudioUnsavedChangesDialogController({
		state,
	});
	return (
		<div
			data-ui-overlay-layer="modal"
			ref={controller.overlayRef}
			tabIndex={-1}
			onKeyDownCapture={controller.onShortcutKeyDownFn}
			onKeyDown={controller.onKeyDownFn}
			className={`fixed inset-0 z-[100] grid place-items-center ${ModalStyle.backdrop} p-[var(--ak-viewport-padding)]`}
		>
			<div
				className={`${ModalStyle.panel} w-full max-w-md p-[var(--ak-modal-padding)]`}
				data-ui="StudioUnsavedChangesDialog"
			>
				<h2 className="text-lg font-semibold">Unsaved changes</h2>
				<div className="mt-2 text-sm leading-6 text-muted">
					<Markdown>
						{
							"**Save** your changes before leaving, or **Discard** them to return to the saved version. Choose **Cancel** to keep editing."
						}
					</Markdown>
				</div>
				{state.error === undefined ? null : (
					<p className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
						{state.error instanceof Error ? state.error.message : String(state.error)}
					</p>
				)}
				<div className="mt-6 flex items-center justify-between gap-4">
					<LinkButton
						data-action="discard unsaved changes"
						className="inline-flex items-center gap-1.5"
						disabled={state.saving}
						onClick={controller.discardFn}
					>
						<Trash2 className="size-4" />
						Discard
					</LinkButton>
					<div className="flex items-center gap-2">
						<Button
							data-action="cancel navigation"
							className="gap-1.5"
							disabled={state.saving}
							onClick={controller.cancelFn}
						>
							<X className="size-4" />
							Cancel
						</Button>
						<PrimaryButton
							data-action="save changes"
							className="gap-1.5"
							disabled={state.saving || !state.canSave}
							title={
								state.canSave
									? undefined
									: "Fix the highlighted fields before saving."
							}
							cursorIntent={state.saving ? "progress" : undefined}
							onClick={controller.saveFn}
						>
							<Save className="size-4" />
							Save
						</PrimaryButton>
					</div>
				</div>
			</div>
		</div>
	);
};

/** Renders and owns interaction focus for the process-wide unsaved-changes prompt. */
export const StudioUnsavedChangesDialog = () => {
	const owner = useStudioUnsavedChangesOwner();
	const state = useSyncExternalStore(owner.subscribeFn, owner.getSnapshotFn, owner.getSnapshotFn);
	return state.promptOpen ? <StudioUnsavedChangesPrompt state={state} /> : null;
};
