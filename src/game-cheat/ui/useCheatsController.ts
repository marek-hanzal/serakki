import { RegistryContext } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { use, useCallback, useEffect, useLayoutEffect, useMemo } from "react";

import { useCheatAvailability } from "~/application-settings/ui/useCheatAvailability";
import { updateGameCheatsAtom } from "~/game-cheat/atom/updateGameCheatsAtom";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

export namespace useCheatsController {
	export interface Props {
		readonly game: PlayableGame;
		readonly onCloseFn: () => boolean;
	}

	export interface Output {
		readonly model: useCheatsModel.View;
		readonly onBackFn: () => void;
	}
}

/** The card retires its callbacks; the exact-Game Atom settles accepted mutations before close. */
export const useCheatsController = ({
	game,
	onCloseFn,
}: useCheatsController.Props): useCheatsController.Output => {
	const registry = use(RegistryContext);
	const router = useRouter();
	const navigationPending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const model = useCheatsModel(game);
	const { available } = useCheatAvailability();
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
			registry.get(updateGameCheatsAtom(game)).kind !== "pending" &&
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
	const setEnabledFn = useCallback(
		(enabled: boolean) => {
			if (canActFn()) model.setEnabledFn(enabled);
		},
		[
			canActFn,
			model.setEnabledFn,
		],
	);
	const setSpeedUpGameplayFn = useCallback(
		(enabled: boolean) => {
			if (canActFn()) model.setSpeedUpGameplayFn(enabled);
		},
		[
			canActFn,
			model.setSpeedUpGameplayFn,
		],
	);
	const guardedModel = useMemo(
		() => ({
			blocked: model.blocked || navigationPending || !available,
			enabled: model.enabled,
			speedUpGameplay: model.speedUpGameplay,
			status: model.status,
			setEnabledFn,
			setSpeedUpGameplayFn,
		}),
		[
			model,
			navigationPending,
			available,
			setEnabledFn,
			setSpeedUpGameplayFn,
		],
	);
	return {
		model: guardedModel,
		onBackFn,
	};
};
