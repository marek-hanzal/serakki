import { useRouter, useRouterState } from "@tanstack/react-router";
import { Cause, Effect } from "effect";
import type { RootContext } from "~/routing/context/RootContext";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";

export namespace useGameEntryErrorController {
	export interface Props {
		readonly error: unknown;
		readonly rendererRuntime: RootContext["rendererRuntime"];
	}

	export interface Output {
		readonly blocked: boolean;
		readonly canExitFn: () => boolean;
	}
}

/** Owns one sessionless entry failure's exit consent; the native Link retains navigation settlement. */
export const useGameEntryErrorController = ({
	error,
	rendererRuntime,
}: useGameEntryErrorController.Props): useGameEntryErrorController.Output => {
	const router = useRouter();
	const location = useRouterState({
		select: (state) => state.location,
		structuralSharing: false,
	});
	const pending = useRouterState({
		select: (state) => state.status === "pending",
	});
	if (Cause.isCause(error) || error instanceof CriticalGameLifecycleError) throw error;
	const state = rendererRuntime.runSync(
		GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
	);
	if (state._tag === "Broken") throw state.error;
	if (state._tag === "Active") throw error;
	return {
		blocked: pending,
		canExitFn: () => router.state.status !== "pending" && router.state.location === location,
	};
};
