import type { RegisteredRouter } from "@tanstack/react-router";
import type { RoutePaths } from "@tanstack/router-core";
import { useLayoutEffect, useRef } from "react";
import { isMatching, type P } from "ts-pattern";
import type { StudioUnsavedChangesSession } from "~studio/authoring-session/type/StudioUnsavedChangesSession";
import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";

export namespace useStudioUnsavedChangesRegistration {
	/** Destinations that keep the draft mounted, so leaving for them needs no leave decision. */
	export interface Route {
		/** Exact full paths of the destinations. */
		readonly paths: ReadonlyArray<RoutePaths<RegisteredRouter["routeTree"]>>;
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
	const propsRef = useRef(props);
	propsRef.current = props;
	useLayoutEffect(
		() =>
			owner.registerFn(props.id, {
				discardFn: () => propsRef.current.discardFn(),
				isDirtyFn: () => propsRef.current.isDirtyFn(),
				isValidFn: () => propsRef.current.isValidFn(),
				ownsRouteFn: (location) => {
					const { route } = propsRef.current;
					return (
						route.paths.some((path) => location.fullPath === path) &&
						isMatching(route.params)(location.params)
					);
				},
				saveFn: () => propsRef.current.saveFn(),
			}),
		[
			owner,
			props.id,
		],
	);
	useLayoutEffect(() => owner.refreshFn());
};
