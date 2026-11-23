import { useAtomRef } from "@effect/atom-react";
import { useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import { Cause, Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useMemo } from "react";

export namespace useFailedGameActionController {
	export interface Props {
		readonly error: unknown;
	}
	export interface Output {
		/** The visit's receipt is an exact verified save failure, so Retry clears that save. */
		readonly saveFailure: boolean;
		readonly blocked: boolean;
		readonly retryFn: () => void;
	}
}

/** Owns one failure visit's retry consent; Router and the installed resource retain cleanup settlement. */
export const useFailedGameActionController = ({
	error,
}: useFailedGameActionController.Props): useFailedGameActionController.Output => {
	const router = useRouter();
	const match = useMatch({
		from: "/_app/action/discard-failed-game",
		structuralSharing: false,
	});
	const location = useRouterState({
		select: (state) => state.location,
		structuralSharing: false,
	});
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const { rendererRuntime } = match.context;
	// One failure visit owns its rejection; a late rejection after the visit reaches no reader.
	const failureRef = useMemo(
		() => AtomRef.make<Cause.Cause<unknown> | undefined>(undefined),
		[
			router,
			match,
			error,
			location,
		],
	);
	// The receipt kind this visit presents; a later failure needs its own visit.
	const saveFailure = useMemo(() => {
		const state = rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
		);
		if (state._tag !== "Failed") return false;
		const receiptError = Option.getOrUndefined(readExactCauseFailureFn(state.failure.cause));
		return receiptError instanceof GameSaveBootstrapError;
	}, [
		router,
		match,
		error,
		location,
		rendererRuntime,
	]);
	const failure = useAtomRef(failureRef);
	// A controller/render failure cannot become another failed-Game action offer.
	if (match.error !== error) throw error;
	if (error instanceof CriticalGameLifecycleError || Cause.isCause(error)) throw error;
	if (failure !== undefined) throw failure;
	const reportRejectionFn = (rejection: unknown) => {
		if (router.state.location !== location) return;
		failureRef.set(Cause.isCause(rejection) ? rejection : Cause.fail(rejection));
	};
	const retryFn = () => {
		if (router.state.location !== location || router.state.status === "pending") return;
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
		saveFailure,
		blocked: routePending,
		retryFn,
	};
};
