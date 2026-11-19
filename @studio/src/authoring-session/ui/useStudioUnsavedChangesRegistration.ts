import { useLayoutEffect, useRef } from "react";
import type { StudioUnsavedChangesSession } from "~studio/authoring-session/type/StudioUnsavedChangesSession";
import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";

interface StudioUnsavedChangesRegistrationProps extends StudioUnsavedChangesSession {
	readonly id: string;
}

/** Registers one mounted Studio form session with the process-owned leave contract. */
export const useStudioUnsavedChangesRegistration = (
	props: StudioUnsavedChangesRegistrationProps,
) => {
	const owner = useStudioUnsavedChangesOwner();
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
