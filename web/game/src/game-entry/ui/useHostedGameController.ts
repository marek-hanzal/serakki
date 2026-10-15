import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { InstalledGameEngineResource } from "~/installed-game/type/Game";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { acquireHostedGameFx } from "../fx/acquireHostedGameFx";
import { resolveHostedGameEntryFx } from "../fx/resolveHostedGameEntryFx";
import type { GameEntrySchema } from "../schema/GameEntrySchema";

export namespace useHostedGameController {
	export interface Props {
		readonly entry: GameEntrySchema.Type;
		readonly myUrl: string;
	}
	export type State =
		| {
				readonly kind: "loading";
		  }
		| {
				readonly kind: "confirm-new";
				readonly packageId: string;
				readonly title: string;
		  }
		| {
				readonly kind: "playing";
				readonly resource: InstalledGameEngineResource;
		  }
		| {
				readonly kind: "failed";
				readonly error: unknown;
		  };
	export interface Output {
		readonly state: State;
		readonly panel: "board" | "settings" | "cheats";
		readonly navigation: GameMenuNavigation;
		readonly startFn: (newGame: boolean) => void;
		readonly returnToBoardFn: () => void;
	}
}

/** React retains only adopted resource identity; the installed service owns all session transitions. */
export const useHostedGameController = ({
	entry,
	myUrl,
}: useHostedGameController.Props): useHostedGameController.Output => {
	const [state, setStateFn] = useState<useHostedGameController.State>({
		kind: "loading",
	});
	const [panel, setPanelFn] = useState<useHostedGameController.Output["panel"]>("board");
	const controllerRef = useRef<AbortController | null>(null);
	const startPendingRef = useRef(false);
	const consumeResetIntentFn = useCallback(() => {
		const url = new URL(window.location.href);
		url.searchParams.delete("newGame");
		window.history.replaceState(null, "", url);
	}, []);
	const publishFailureFn = useCallback((cause: Cause.Cause<unknown>) => {
		const failure = readExactCauseFailureFn(cause);
		setStateFn({
			kind: "failed",
			error: Option.isSome(failure) ? failure.value : cause,
		});
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		controllerRef.current = controller;
		void RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const selected = yield* resolveHostedGameEntryFx(entry);
				if (selected.confirmNewGame) {
					setStateFn({
						kind: "confirm-new",
						packageId: selected.packageId,
						title: selected.title,
					});
					return;
				}
				consumeResetIntentFn();
				const resource = yield* acquireHostedGameFx(selected.packageId);
				if (!controller.signal.aborted)
					setStateFn({
						kind: "playing",
						resource,
					});
			}),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (!controller.signal.aborted && Exit.isFailure(exit)) publishFailureFn(exit.cause);
		});
		return () => {
			controllerRef.current = null;
			controller.abort();
		};
	}, [
		entry,
		consumeResetIntentFn,
		publishFailureFn,
	]);

	const startFn = useCallback(
		(newGame: boolean) => {
			const controller = controllerRef.current;
			if (state.kind !== "confirm-new" || controller === null || startPendingRef.current)
				return;
			startPendingRef.current = true;
			consumeResetIntentFn();
			setStateFn({
				kind: "loading",
			});
			void RendererRuntime.runPromiseExit(acquireHostedGameFx(state.packageId, newGame), {
				signal: controller.signal,
			}).then((exit) => {
				if (controller.signal.aborted) return;
				if (Exit.isFailure(exit)) publishFailureFn(exit.cause);
				else
					setStateFn({
						kind: "playing",
						resource: exit.value,
					});
			});
		},
		[
			state,
			consumeResetIntentFn,
			publishFailureFn,
		],
	);

	const resource = state.kind === "playing" ? state.resource : undefined;
	const navigation = useMemo<GameMenuNavigation>(() => {
		const readResourceFn = () => {
			if (resource === undefined) throw new Error("A playable Game is required.");
			return resource;
		};
		const openPanelFn = async (next: "settings" | "cheats") => {
			await RendererRuntime.runPromise(
				readResourceFn().game.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.pause))),
			);
			setPanelFn(next);
		};
		return {
			settingsFn: () => openPanelFn("settings"),
			cheatsFn: () => openPanelFn("cheats"),
			mainMenuFn: async () => {
				await RendererRuntime.runPromise(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.releaseFx({
								resource: readResourceFn(),
							}),
						),
					),
				);
				window.location.assign(myUrl);
			},
			loadFn: async (slot) => {
				const current = readResourceFn();
				await RendererRuntime.runPromise(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.restoreFx({
								resource: current,
								slot,
							}),
						),
					),
				);
				setStateFn({
					kind: "loading",
				});
				const next = await RendererRuntime.runPromiseExit(
					acquireHostedGameFx(current.game.directory.packageId),
				);
				if (Exit.isFailure(next)) publishFailureFn(next.cause);
				else
					setStateFn({
						kind: "playing",
						resource: next.value,
					});
			},
			hardResetFn: async () => {
				const current = readResourceFn();
				await RendererRuntime.runPromise(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.resetFx({
								resource: current,
							}),
						),
					),
				);
				setStateFn({
					kind: "loading",
				});
				const next = await RendererRuntime.runPromiseExit(
					acquireHostedGameFx(current.game.directory.packageId),
				);
				if (Exit.isFailure(next)) publishFailureFn(next.cause);
				else
					setStateFn({
						kind: "playing",
						resource: next.value,
					});
			},
		};
	}, [
		resource,
		myUrl,
		publishFailureFn,
	]);
	const returnToBoardFn = useCallback(() => setPanelFn("board"), []);
	return {
		state,
		panel,
		navigation,
		startFn,
		returnToBoardFn,
	};
};
