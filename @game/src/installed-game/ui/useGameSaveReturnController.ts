import { useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import { Cause, Effect, Exit } from "effect";
import { useLayoutEffect, useMemo } from "react";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

export namespace useGameSaveReturnController {
	export interface Props {
		readonly error: unknown;
	}
	export interface Output {
		readonly packageId: string;
		readonly blocked: boolean;
		readonly canReturnFn: () => boolean;
	}
}

/** Owns one rejected save's return consent; native Link/Router own accepted navigation. */
export const useGameSaveReturnController = ({
	error,
}: useGameSaveReturnController.Props): useGameSaveReturnController.Output => {
	const router = useRouter();
	const match = useMatch({
		from: "/desktop/game/$packageId/action/load",
		structuralSharing: false,
	});
	const location = useRouterState({
		select: (state) => state.location,
		structuralSharing: false,
	});
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const { gameEngineResource: resource, rendererRuntime } = match.context;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			router,
			match,
			error,
			location,
			resource,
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
	resource.assertUsableFn();
	if (error instanceof CriticalGameLifecycleError) throw error;
	if (Cause.isCause(error)) throw error;
	if (match.error !== error) throw error;
	const canReturnFn = () => {
		if (
			// biome-ignore lint/plugin/review-long-condition: Retry may return only while the owner is active and the Router still presents the exact failed match.
			!owner.active ||
			router.state.status === "pending" ||
			router.state.location !== location ||
			resource.getCriticalFailureFn() !== null ||
			!router.state.matches.some(
				(current) =>
					current === match && current.status === "error" && current.error === error,
			)
		)
			return false;
		// Finalized resources can still be noncritical; only the live authority may admit this exact Game.
		const current = rendererRuntime.runSync(
			Effect.exit(GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx))),
		);
		return Exit.isSuccess(current) && current.value === resource;
	};
	return {
		packageId: match.params.packageId,
		blocked: routePending,
		canReturnFn,
	};
};
