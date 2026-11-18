import { useRef } from "react";

/** Keeps one immutable seed reachable until its exact routed owner leaves or is replaced. */
export const useStudioRetainedSource = <Value>(identity: string, source: Value | undefined) => {
	const retained = useRef({
		identity,
		source,
	});
	if (retained.current.identity !== identity || source !== undefined)
		retained.current = {
			identity,
			source,
		};
	return source ?? retained.current.source;
};
