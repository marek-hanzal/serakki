import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { use, useCallback, useEffect, useLayoutEffect, useMemo } from "react";

import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import { updatePlaybackControlAtom } from "~/game-playback/atom/updatePlaybackControlAtom";
import { usePlaybackControl } from "~/game-playback/ui/usePlaybackControl";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

export namespace useCheatsController {
	export interface Props {
		readonly game: PlayableGame;
		readonly onCloseFn: () => boolean;
	}

	export interface Output {
		readonly model: usePlaybackControl.View;
		readonly onBackFn: () => void;
	}
}

/**
 * The card retires its callbacks and admits Speed up only under the Cheats preference;
 * the exact-Game playback Atom settles accepted mutations before close.
 */
export const useCheatsController = ({
	game,
	onCloseFn,
}: useCheatsController.Props): useCheatsController.Output => {
	const registry = use(RegistryContext);
	const router = useRouter();
	const navigationPending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const model = usePlaybackControl(game);
	const available = useAtomValue(CheatAvailabilityAtom);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			game,
			registry,
			router,
			onCloseFn,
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
	const canActFn = useCallback(
		() => owner.active && router.state.status !== "pending",
		[
			owner,
			router,
		],
	);
	const onBackFn = useCallback(() => {
		// React's blocked projection may still be stale immediately after a checkbox command.
		if (
			canActFn() &&
			registry.get(updatePlaybackControlAtom(game)).kind !== "pending" &&
			onCloseFn()
		)
			owner.active = false;
	}, [
		canActFn,
		registry,
		game,
		onCloseFn,
		owner,
	]);
	useEffect(() => {
		if (!available && !model.blocked && !navigationPending) onBackFn();
	}, [
		available,
		model.blocked,
		navigationPending,
		onBackFn,
	]);
	const setSpeedUpGameplayFn = useCallback(
		(enabled: boolean) => {
			// The Cheats preference admits Speed up synchronously, ahead of a stale React projection.
			if (canActFn() && registry.get(CheatAvailabilityAtom))
				model.setSpeedUpGameplayFn(enabled);
		},
		[
			canActFn,
			registry,
			model.setSpeedUpGameplayFn,
		],
	);
	const guardedModel = useMemo(
		() => ({
			blocked: model.blocked || navigationPending || !available,
			speedUpGameplay: model.speedUpGameplay,
			status: model.status,
			setSpeedUpGameplayFn,
		}),
		[
			model,
			navigationPending,
			available,
			setSpeedUpGameplayFn,
		],
	);
	return {
		model: guardedModel,
		onBackFn,
	};
};
