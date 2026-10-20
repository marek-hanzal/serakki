import { useAtomRef } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Cause } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useLayoutEffect, useMemo } from "react";
import type { GameDocumentNavigation } from "../type/GameDocumentNavigation";

export namespace useGameFailureController {
	export interface Props extends GameDocumentNavigation {
		readonly error: unknown;
	}
	export interface Output {
		readonly blocked: boolean;
		readonly navigationError: string | undefined;
		readonly returnToMyFn: () => Promise<void>;
		readonly reloadFn: () => void;
	}
}

/** One failure visit owns admission; the document Router settles accepted navigation. */
export const useGameFailureController = ({
	error,
	returnToMyFn,
	reloadFn,
}: useGameFailureController.Props): useGameFailureController.Output => {
	const router = useRouter();
	const location = useRouterState({
		select: (state) => state.location,
	});
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const owner = useMemo(
		() => ({
			active: false,
			result: AtomRef.make<AsyncResult.AsyncResult<void, unknown>>(AsyncResult.initial()),
		}),
		[
			error,
			returnToMyFn,
			reloadFn,
			router,
			location,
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
	const canActFn = () =>
		owner.active &&
		!owner.result.value.waiting &&
		router.state.location === location &&
		router.state.status !== "pending";
	const returnToHubFn = async () => {
		if (!canActFn()) return;
		const pending = AsyncResult.initial<void, unknown>(true);
		owner.result.set(pending);
		let settled: AsyncResult.AsyncResult<void, unknown>;
		try {
			await returnToMyFn();
			settled = AsyncResult.success(undefined);
		} catch (error) {
			settled = AsyncResult.failure(Cause.isCause(error) ? error : Cause.fail(error));
		}
		if (!owner.active || owner.result.value !== pending) return;
		// A competing route keeps its accepted navigation; an obsolete rejection cannot replace it.
		owner.result.set(
			router.state.location === location && router.state.status !== "pending"
				? settled
				: AsyncResult.initial(),
		);
	};
	const reloadGameFn = () => {
		if (!canActFn()) return;
		// Reload returns before the document leaves, so retain admission until this visit retires.
		owner.result.set(AsyncResult.initial(true));
		try {
			reloadFn();
		} catch (error) {
			owner.result.set(AsyncResult.failure(Cause.isCause(error) ? error : Cause.fail(error)));
		}
	};
	return {
		blocked: result.waiting || routePending,
		navigationError: AsyncResult.isFailure(result) ? Cause.pretty(result.cause) : undefined,
		returnToMyFn: returnToHubFn,
		reloadFn: reloadGameFn,
	};
};
