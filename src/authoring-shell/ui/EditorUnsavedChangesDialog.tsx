import { Mx } from "~/translation/ui/Mx";
import { useEditorSaveShortcut } from "~/editor-control/ui/useEditorSaveShortcut";
import { useEditorDiscardShortcut } from "~/editor-control/ui/useEditorDiscardShortcut";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Save, Trash2, X } from "lucide-react";
import { useSyncExternalStore, type KeyboardEvent } from "react";

import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { Button, PrimaryButton } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";
import { useOverlayFocus } from "~/ui/ui/useOverlayFocus";
import { hasModifierKeyFn } from "~/ui/fn/hasModifierKeyFn";
import type { EditorUnsavedChangesSnapshot } from "~/authoring-session/service/EditorUnsavedChanges";

const EditorUnsavedChangesPrompt = ({
	state,
}: {
	readonly state: EditorUnsavedChangesSnapshot;
}) => {
	const translator = useTranslator();
	const owner = useEditorUnsavedChangesOwner();
	const focus = useOverlayFocus({
		onCloseFn: () => void owner.decideFn("discard"),
	});

	useEditorSaveShortcut({
		target: focus.overlayRef,
		saveEnabled: !state.saving && state.canSave,
		saveFn: () => owner.decideFn("save"),
	});
	useEditorDiscardShortcut({
		discardEnabled: !state.saving,
		discardFn: () => owner.decideFn("discard"),
		scope: "dialog",
	});
	const onShortcutKeyDownFn = (event: KeyboardEvent<HTMLDivElement>) => {
		const isDecisionShortcut = event.key === "c" || event.key === "s";
		if (event.defaultPrevented || hasModifierKeyFn(event) || !isDecisionShortcut) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.repeat || event.nativeEvent.isComposing || state.saving) return;
		if (event.key === "s" && !state.canSave) return;
		void owner.decideFn(event.key === "c" ? "cancel" : "save");
	};
	return (
		<div
			ref={focus.overlayRef}
			tabIndex={-1}
			onKeyDownCapture={onShortcutKeyDownFn}
			onKeyDown={focus.onKeyDownFn}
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
						onClick={() => void owner.decideFn("discard")}
					>
						<Trash2 className="size-4" />
						{translator.textFn("Discard")}
					</LinkButton>
					<div className="flex items-center gap-2">
						<Button
							data-action="cancel navigation"
							className="gap-1.5"
							disabled={state.saving}
							onClick={() => void owner.decideFn("cancel")}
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
							onClick={() => void owner.decideFn("save")}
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
