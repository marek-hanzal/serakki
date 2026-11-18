import { useAtomRef } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useCallback, useEffect, useLayoutEffect, useMemo } from "react";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

export namespace useAboutController {
	export interface Output {
		readonly pending: boolean;
		readonly error: string | undefined;
		readonly backFn: () => Promise<void>;
	}
}

const errorMessageFn = (error: unknown): string => {
	try {
		return error instanceof Error ? error.message : String(error);
	} catch {
		return "Unknown navigation error";
	}
};

/** Owns one About visit's Back admission and presentation; the Router settles accepted navigation. */
export const useAboutController = (): useAboutController.Output => {
	const router = useRouter();
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const owner = useMemo(
		() => ({
			active: false,
			result: AtomRef.make<AsyncResult.AsyncResult<void, unknown>>(AsyncResult.initial()),
		}),
		[
			router,
		],
	);
	const result = useAtomRef(owner.result);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const backFn = useCallback(async () => {
		if (
			!owner.active ||
			owner.result.value.waiting ||
			router.state.status === "pending" ||
			!router
				.matchRoutes(router.state.location)
				.some((route) => route.routeId === "/desktop/_launcher/about")
		)
			return;
		const source = router.state.location;
		const pending = AsyncResult.initial<void, unknown>(true);
		owner.result.set(pending);
		let settled: AsyncResult.AsyncResult<void, unknown>;
		try {
			await router.navigate({
				to: "/desktop/main-menu",
			});
			settled = AsyncResult.success(undefined);
		} catch (error) {
			settled = AsyncResult.fail(error);
		}
		if (!owner.active || owner.result.value !== pending) return;
		// A superseded navigation still settles its claim, but cannot publish an obsolete error.
		owner.result.set(router.state.location === source ? settled : AsyncResult.initial());
	}, [
		owner,
		router,
	]);
	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			void backFn();
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		backFn,
	]);
	return {
		pending: result.waiting || routePending,
		error: AsyncResult.isFailure(result)
			? errorMessageFn(Option.getOrUndefined(readExactCauseFailureFn(result.cause)))
			: undefined,
		backFn,
	};
};
