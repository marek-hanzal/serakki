import { useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";

export namespace useGameEngineErrorController {
	export interface Props {
		readonly error: unknown;
		readonly packageId: string;
	}
	export interface Output {
		readonly failedPackageId: string | null;
		readonly blocked: boolean;
		readonly canExitFn: () => boolean;
	}
}

/** Owns one bootstrap failure's exit consent; native Links and Router retain navigation settlement. */
export const useGameEngineErrorController = ({
	error,
	packageId,
}: useGameEngineErrorController.Props): useGameEngineErrorController.Output => {
	const router = useRouter();
	const match = useMatch({
		from: "/desktop/action/load-game/$packageId",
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
	const service = rendererRuntime.runSync(GameEngineResourceFx);
	const owner = useMemo(
		() => ({
			active: false,
			receipt: rendererRuntime.runSync(service.failedBootstrapFx),
		}),
		[
			router,
			match,
			error,
			packageId,
			location,
			rendererRuntime,
			service,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	// A presentation failure cannot authorize another discard or save cleanup.
	if (match.error !== error) throw error;
	if (error instanceof CriticalGameLifecycleError) throw error;
	if (Cause.isCause(error)) throw error;
	const receipt = owner.receipt;
	const failure = receipt === null ? Option.none() : readExactCauseFailureFn(receipt.cause);
	// Pre-bootstrap and cleanup rejections may leave no matching bootstrap error to discard.
	const failedPackageId =
		receipt !== null && Option.isSome(failure) && failure.value === error
			? receipt.packageId
			: null;
	const canExitFn = () => {
		if (
			// biome-ignore lint/plugin/review-long-condition: Exit consent requires this exact mounted error visit, settled Router location and package match together before consulting its canonical receipt.
			!owner.active ||
			router.state.status === "pending" ||
			router.state.location !== location ||
			match.params.packageId !== packageId ||
			!router.state.matches.some(
				(current) =>
					current === match && current.status === "error" && current.error === error,
			)
		)
			return false;
		const current = rendererRuntime.runSync(Effect.exit(service.failedBootstrapFx));
		return Exit.isSuccess(current) && current.value === receipt;
	};
	return {
		failedPackageId,
		blocked: routePending,
		canExitFn,
	};
};
