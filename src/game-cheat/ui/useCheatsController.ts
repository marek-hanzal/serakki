import { RegistryContext } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Effect } from "effect";
import { use, useCallback, useEffect, useLayoutEffect, useMemo } from "react";

import { useCheatAvailability } from "~/application-settings/ui/useCheatAvailability";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";

export namespace useCheatsController {
	export interface Props {
		readonly game: PlayableGame;
		readonly returnToBoardFx: (replace: boolean) => Effect.Effect<void, unknown>;
	}

	export interface Output {
		readonly available: boolean;
		readonly model: useCheatsModel.Model;
		readonly onBackFn: () => void;
	}
}

/** Settles exact-Game Cheat commands before admitting a host's revocation exit. */
export const useCheatsController = ({
	game,
	returnToBoardFx,
}: useCheatsController.Props): useCheatsController.Output => {
	const registry = use(RegistryContext);
	const router = useRouter();
	const navigationPending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const model = useCheatsModel(game);
	const { available } = useCheatAvailability();
	// A visit owns callback admission and one revocation attempt; the Atom owns settlement.
	const owner = useMemo(
		() => ({
			active: false,
			revocationAttempted: false,
		}),
		[
			game,
			registry,
			router,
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
	const requestExitFn = useCallback(
		(replace: boolean) => {
			if (!canActFn()) return;
			model.requestExitFn(
				Effect.suspend(() => {
					if (!canActFn()) return Effect.void;
					if (replace) owner.revocationAttempted = true;
					return returnToBoardFx(replace);
				}),
			);
		},
		[
			owner,
			canActFn,
			model.requestExitFn,
			returnToBoardFx,
		],
	);
	useEffect(() => {
		if (!owner.active) return;
		if (available) {
			owner.revocationAttempted = false;
			return;
		}
		// An accepted host departure wins; an idle retained visit can still admit revocation later.
		if (model.blocked || navigationPending || owner.revocationAttempted) return;
		requestExitFn(true);
	}, [
		available,
		owner,
		model.blocked,
		navigationPending,
		requestExitFn,
	]);
	const onBackFn = useCallback(
		() => requestExitFn(false),
		[
			requestExitFn,
		],
	);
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
			blocked: model.blocked || navigationPending,
			enabled: model.enabled,
			speedUpGameplay: model.speedUpGameplay,
			status: model.status,
			requestExitFn: model.requestExitFn,
			setEnabledFn,
			setSpeedUpGameplayFn,
		}),
		[
			model,
			navigationPending,
			setEnabledFn,
			setSpeedUpGameplayFn,
		],
	);
	return {
		available,
		model: guardedModel,
		onBackFn,
	};
};
