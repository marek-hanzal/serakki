import { useLayoutEffect, useMemo } from "react";

/** Login and registration observe a code request only for their current return target and mounted visit. */
export const useAccountRequestLifetime = ({
	returnTo,
	readActiveFn,
	releaseFn,
}: {
	readonly returnTo: string | undefined;
	readonly readActiveFn: () => AbortController | null;
	readonly releaseFn: (request: AbortController) => void;
}) => {
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			returnTo,
		],
	);
	// Retire observation without remounting the native email or Terms drafts, including during hydration.
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
			const request = readActiveFn();
			if (request === null) return;
			request.abort();
			releaseFn(request);
		};
	}, [
		owner,
		readActiveFn,
		releaseFn,
	]);
	return owner;
};
