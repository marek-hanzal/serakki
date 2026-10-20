import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Save, Trash2, X } from "lucide-react";
import { useSyncExternalStore } from "react";

import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesOwner";
import { Button } from "~/ui/ui/Button";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { useEditorUnsavedChangesDialogController } from "./useEditorUnsavedChangesDialogController";

interface EditorUnsavedChangesPromptProps extends useEditorUnsavedChangesDialogController.Props {}

const EditorUnsavedChangesPrompt = ({ state }: EditorUnsavedChangesPromptProps) => {
	const translator = useTranslator();
	const controller = useEditorUnsavedChangesDialogController({
		state,
	});
	return (
		<div
			data-ui-overlay-layer="modal"
			ref={controller.overlayRef}
			tabIndex={-1}
			onKeyDownCapture={controller.onShortcutKeyDownFn}
			onKeyDown={controller.onKeyDownFn}
			className="fixed inset-0 z-[100] grid place-items-center bg-overlay/95 p-[var(--ak-viewport-padding)]"
		>
			<div
				className="w-full max-w-md rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
				data-ui="EditorUnsavedChangesDialog"
			>
				<h2 className="text-lg font-semibold">{translator.textFn("Unsaved changes")}</h2>
				<div className="mt-2 text-sm leading-6 text-muted">
					<Mx label="Editor unsaved changes description" />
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
						{translator.textFn("Discard")}
					</LinkButton>
					<div className="flex items-center gap-2">
						<Button
							data-action="cancel navigation"
							className="gap-1.5"
							disabled={state.saving}
							onClick={controller.cancelFn}
						>
							<X className="size-4" />
							{translator.textFn("Cancel")}
						</Button>
						<PrimaryButton
							data-action="save changes"
							className="gap-1.5"
							disabled={state.saving || !state.canSave}
							title={
								state.canSave
									? undefined
									: translator.textFn("Fix the highlighted fields before saving.")
							}
							cursorIntent={state.saving ? "progress" : undefined}
							onClick={controller.saveFn}
						>
							<Save className="size-4" />
							{translator.textFn("Save")}
						</PrimaryButton>
					</div>
				</div>
			</div>
		</div>
	);
};

/** Renders and owns interaction focus for the process-wide unsaved-changes prompt. */
export const EditorUnsavedChangesDialog = () => {
	const owner = useEditorUnsavedChangesOwner();
	const state = useSyncExternalStore(owner.subscribeFn, owner.getSnapshotFn, owner.getSnapshotFn);
	return state.promptOpen ? <EditorUnsavedChangesPrompt state={state} /> : null;
};
