import { useAtomValue } from "@effect/atom-react";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";

export const useStudioUnsavedChangesOwner = () => {
	const owner = useAtomValue(StudioUnsavedChangesOwnerAtom);
	if (owner === undefined) throw new Error("Studio unsaved-changes owner is not configured.");
	return owner;
};
