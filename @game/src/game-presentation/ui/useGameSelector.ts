import { useMemo, useSyncExternalStore } from "react";

/**
 * Selects disposable presentation values from one Game stream (Board view or session status)
 * without subscribing a component to unrelated changes of that stream.
 */
export const useGameSelector = <Source, Selected>(
	subscribeFn: (listener: () => void) => () => void,
	readSourceFn: () => Source,
	selectorFn: (source: Source) => Selected,
	isEqualFn: (left: Selected, right: Selected) => boolean = Object.is,
): Selected => {
	const readFn = useMemo(() => {
		let selected = selectorFn(readSourceFn());
		return () => {
			const next = selectorFn(readSourceFn());
			if (!isEqualFn(selected, next)) selected = next;
			return selected;
		};
	}, [
		readSourceFn,
		selectorFn,
		isEqualFn,
	]);
	return useSyncExternalStore(subscribeFn, readFn, readFn);
};
