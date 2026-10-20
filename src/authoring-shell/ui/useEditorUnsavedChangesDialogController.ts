import { useLayoutEffect, useMemo, type KeyboardEvent, type RefObject } from "react";
import { match } from "ts-pattern";

import type { EditorUnsavedChangesService } from "~/authoring-session/type/EditorUnsavedChangesService";
import type { EditorUnsavedChangesSnapshot } from "~/authoring-session/type/EditorUnsavedChangesSnapshot";
import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesOwner";
import { useEditorSaveShortcut } from "~/editor-control/ui/useEditorSaveShortcut";
import { hasModifierKeyFn } from "~/ui/fn/hasModifierKeyFn";
import { useOverlayFocus } from "~/ui/ui/useOverlayFocus";

export namespace useEditorUnsavedChangesDialogController {
	export interface Props {
		readonly state: EditorUnsavedChangesSnapshot;
	}

	export interface Output {
		readonly overlayRef: RefObject<HTMLDivElement | null>;
		readonly onKeyDownFn: (event: KeyboardEvent<HTMLDivElement>) => void;
		readonly onShortcutKeyDownFn: (event: KeyboardEvent<HTMLDivElement>) => void;
		readonly saveFn: () => Promise<void>;
		readonly discardFn: () => Promise<void>;
		readonly cancelFn: () => Promise<void>;
	}
}

/** Binds one mounted prompt's decisions and focus; the existing owner settles accepted saves. */
export const useEditorUnsavedChangesDialogController = ({
	state,
}: useEditorUnsavedChangesDialogController.Props): useEditorUnsavedChangesDialogController.Output => {
	const owner = useEditorUnsavedChangesOwner();
	const lifetime = useMemo(
		() => ({
			active: false,
		}),
		[
			owner,
		],
	);
	useLayoutEffect(() => {
		lifetime.active = true;
		return () => {
			lifetime.active = false;
		};
	}, [
		lifetime,
	]);
	const decideFn: EditorUnsavedChangesService["decideFn"] = async (decision) => {
		// Published snapshots are immutable: a replacement or pending Save retires this exact decision view.
		if (!lifetime.active || owner.getSnapshotFn() !== state) return;
		await owner.decideFn(decision);
	};
	const saveFn = () => decideFn("save");
	const discardFn = () => decideFn("discard");
	const cancelFn = () => decideFn("cancel");
	const focus = useOverlayFocus({
		onCloseFn: () => void discardFn(),
	});

	useEditorSaveShortcut({
		target: focus.overlayRef,
		saveEnabled: !state.saving && state.canSave,
		saveFn,
	});
	const onShortcutKeyDownFn = (event: KeyboardEvent<HTMLDivElement>) => {
		const key = event.key;
		if (event.defaultPrevented || hasModifierKeyFn(event)) return;
		if (key !== "c" && key !== "d" && key !== "s") return;
		event.preventDefault();
		event.stopPropagation();
		if (event.repeat || event.nativeEvent.isComposing || state.saving) return;
		if (key === "s" && !state.canSave) return;
		void match(key).with("c", cancelFn).with("d", discardFn).with("s", saveFn).exhaustive();
	};
	return {
		overlayRef: focus.overlayRef,
		onKeyDownFn: focus.onKeyDownFn,
		onShortcutKeyDownFn,
		saveFn,
		discardFn,
		cancelFn,
	};
};
