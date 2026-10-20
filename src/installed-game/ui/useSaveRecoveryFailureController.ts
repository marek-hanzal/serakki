import { useAtomRef } from "@effect/atom-react";
import { useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import { Cause } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useLayoutEffect, useMemo } from "react";

export namespace useSaveRecoveryFailureController {
	export interface Props {
		readonly error: unknown;
	}
	export interface Output {
		readonly blocked: boolean;
		readonly retryFn: () => void;
	}
}

/** Owns one failure visit's retry consent; Router and the installed resource retain cleanup settlement. */
export const useSaveRecoveryFailureController = ({
	error,
}: useSaveRecoveryFailureController.Props): useSaveRecoveryFailureController.Output => {
	const router = useRouter();
	const match = useMatch({
		from: "/desktop/action/recover-game-save",
		structuralSharing: false,
	});
	const location = useRouterState({
		select: (state) => state.location,
		structuralSharing: false,
	});
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const owner = useMemo(
		() => ({
			active: false,
			failure: AtomRef.make<Cause.Cause<unknown> | undefined>(undefined),
		}),
		[
			router,
			match,
			error,
			location,
		],
	);
	const failure = useAtomRef(owner.failure);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	// A controller/render failure cannot become another save-cleanup offer.
	if (match.error !== error) throw error;
	if (failure !== undefined) throw failure;
	const reportRejectionFn = (rejection: unknown) => {
		if (!owner.active || router.state.location !== location) return;
		owner.failure.set(Cause.isCause(rejection) ? rejection : Cause.fail(rejection));
	};
	const retryFn = () => {
		if (
			!owner.active ||
			router.state.location !== location ||
			router.state.status === "pending"
		)
			return;
		// Native invalidation replaces this exact match synchronously, retiring same-tick retry consent.
		if (
			!router.state.matches.some(
				(current) =>
					current === match && current.status === "error" && current.error === error,
			)
		)
			return;
		try {
			void router
				.invalidate({
					filter: (current) => current.id === match.id,
				})
				.catch(reportRejectionFn);
		} catch (rejection) {
			reportRejectionFn(rejection);
		}
	};
	return {
		blocked: routePending,
		retryFn,
	};
};
