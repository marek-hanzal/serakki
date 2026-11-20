import { resolvePath } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { isMatching, type P } from "ts-pattern";
import type { StudioUnsavedChangesSession } from "~studio/authoring-session/type/StudioUnsavedChangesSession";
import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export namespace useStudioUnsavedChangesRegistration {
	/** Destinations that keep the draft mounted, so leaving for them needs no leave decision. */
	export interface Route {
		/** Route literals relative to the Studio entry. */
		readonly paths: ReadonlyArray<string>;
		/** Pattern over the destination params. */
		readonly params: Readonly<Record<string, P.Pattern<unknown>>>;
	}
	export interface Props extends Omit<StudioUnsavedChangesSession, "ownsRouteFn"> {
		readonly id: string;
		readonly route: Route;
	}
}

/** Registers one mounted Studio form session with the process-owned leave contract. */
export const useStudioUnsavedChangesRegistration = (
	props: useStudioUnsavedChangesRegistration.Props,
) => {
	const owner = useStudioUnsavedChangesOwner();
	const studioEntry = useStudioEntry();
	const sessionRef = useRef({
		props,
		studioEntry,
	});
	sessionRef.current = {
		props,
		studioEntry,
	};
	useLayoutEffect(
		() =>
			owner.registerFn(props.id, {
				discardFn: () => sessionRef.current.props.discardFn(),
				isDirtyFn: () => sessionRef.current.props.isDirtyFn(),
				isValidFn: () => sessionRef.current.props.isValidFn(),
				ownsRouteFn: (location) => {
					const { route } = sessionRef.current.props;
					return (
						route.paths.some(
							(path) =>
								location.fullPath ===
								resolvePath(sessionRef.current.studioEntry, path, "preserve"),
						) && isMatching(route.params)(location.params)
					);
				},
				saveFn: () => sessionRef.current.props.saveFn(),
			}),
		[
			owner,
			props.id,
		],
	);
	useLayoutEffect(() => owner.refreshFn());
};
