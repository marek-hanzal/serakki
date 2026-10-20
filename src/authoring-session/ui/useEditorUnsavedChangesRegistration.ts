import { useLayoutEffect, useRef } from "react";
import type { EditorUnsavedChangesSession } from "~/authoring-session/type/EditorUnsavedChangesSession";
import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesOwner";

interface EditorUnsavedChangesRegistrationProps extends EditorUnsavedChangesSession {
	readonly id: string;
}

/** Registers one mounted editor form session with the process-owned leave contract. */
export const useEditorUnsavedChangesRegistration = (
	props: EditorUnsavedChangesRegistrationProps,
) => {
	const owner = useEditorUnsavedChangesOwner();
	const sessionRef = useRef(props);
	sessionRef.current = props;
	useLayoutEffect(
		() =>
			owner.registerFn(props.id, {
				discardFn: () => sessionRef.current.discardFn(),
				isDirtyFn: () => sessionRef.current.isDirtyFn(),
				isValidFn: () => sessionRef.current.isValidFn(),
				ownsRouteFn: (location) => sessionRef.current.ownsRouteFn(location),
				saveFn: () => sessionRef.current.saveFn(),
			}),
		[
			owner,
			props.id,
		],
	);
	useLayoutEffect(() => owner.refreshFn());
};
