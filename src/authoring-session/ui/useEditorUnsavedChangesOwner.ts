import { useAtomValue } from "@effect/atom-react";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";

export const useEditorUnsavedChangesOwner = () => {
	const owner = useAtomValue(EditorUnsavedChangesOwnerAtom);
	if (owner === undefined) throw new Error("Editor unsaved-changes owner is not configured.");
	return owner;
};
