import { type PropsWithChildren, useSyncExternalStore } from "react";
import type { InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";

/**
 * Delivers the exact mounted Game resource's first background failure to the
 * host error boundary. Controlled native close remains terminal and
 * must finish even when its best-effort final save reports a failure.
 */
export const GameCriticalFailureBoundary = ({
	children,
	resource,
	controlledClose = false,
}: PropsWithChildren<{
	readonly resource: Pick<
		InstalledGameEngineResource,
		"subscribeCriticalFailureFn" | "getCriticalFailureFn"
	>;
	readonly controlledClose?: boolean;
}>) => {
	const failure = useSyncExternalStore(
		resource.subscribeCriticalFailureFn,
		resource.getCriticalFailureFn,
		resource.getCriticalFailureFn,
	);
	if (!controlledClose && failure !== null) throw failure;
	return children;
};
