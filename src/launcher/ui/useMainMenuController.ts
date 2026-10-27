import { useAtomRef } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Effect, Fiber } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";

export namespace useMainMenuController {
	export interface Props {
		readonly packageId: string | null;
		readonly saves: readonly GameSaveStorage.Slot[];
	}

	export interface Output {
		readonly gameAvailable: boolean;
		readonly hasSave: boolean;
		readonly canContinue: boolean;
		readonly confirmingNewGame: boolean;
		readonly pending: boolean;
		readonly confirmNewGameFn: () => void;
		readonly cancelNewGameFn: () => void;
		readonly playFn: () => boolean;
		readonly newGameFn: () => boolean;
	}
}

/** Consent belongs to one package/save snapshot; accepted game navigation settles in the Router. */
export const useMainMenuController = ({
	packageId,
	saves,
}: useMainMenuController.Props): useMainMenuController.Output => {
	const router = useRouter();
	const pending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const savedAt = GameSaveSlotSchema.options.map(
		(slot) => saves.find((save) => save.slot === slot)?.savedAt ?? null,
	);
	const savesKey = JSON.stringify(savedAt);
	const owner = useMemo(
		() => ({
			active: false,
			confirmation: AtomRef.make<{
				readonly token: symbol;
				readonly accepted: boolean;
			} | null>(null),
		}),
		[
			router,
			packageId,
			savesKey,
		],
	);
	const confirmation = useAtomRef(owner.confirmation);
	const hasSave = savedAt.some((at) => at !== null);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	useEffect(() => {
		if (confirmation === null || confirmation.accepted) return;
		const fiber = RendererRuntime.runFork(
			Effect.sleep(5_000).pipe(
				Effect.andThen(
					Effect.sync(() => {
						if (owner.active && owner.confirmation.value === confirmation)
							owner.confirmation.set(null);
					}),
				),
			),
		);
		return () => {
			RendererRuntime.runFork(Fiber.interrupt(fiber));
		};
	}, [
		owner,
		confirmation,
	]);
	const admitsFn = () =>
		owner.active &&
		packageId !== null &&
		router.state.status !== "pending" &&
		router
			.matchRoutes(router.state.location)
			.some((route) => route.routeId === "/desktop/_launcher/main-menu");
	const confirmNewGameFn = () => {
		if (admitsFn() && hasSave && owner.confirmation.value === null)
			owner.confirmation.set({
				token: Symbol(),
				accepted: false,
			});
	};
	const cancelNewGameFn = () => {
		// An exiting Cancel button must not clear a subsequent confirmation in the same visit.
		if (admitsFn() && owner.confirmation.value === confirmation) owner.confirmation.set(null);
	};
	const newGameFn = () => {
		if (
			!admitsFn() ||
			confirmation === null ||
			confirmation.accepted ||
			owner.confirmation.value !== confirmation
		)
			return false;
		// Consume synchronously before the Link admits navigation, including a second same-tick click.
		owner.confirmation.set({
			...confirmation,
			accepted: true,
		});
		return true;
	};
	return {
		gameAvailable: packageId !== null,
		hasSave,
		canContinue: saves.some((save) => save.slot === "current" && save.savedAt !== null),
		confirmingNewGame: confirmation !== null,
		pending,
		confirmNewGameFn,
		cancelNewGameFn,
		playFn: admitsFn,
		newGameFn,
	};
};
