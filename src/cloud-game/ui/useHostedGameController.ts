import { useNavigate, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { type GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { createCloudGameSessionFx } from "~/cloud-game/fx/createCloudGameSessionFx";
import { resolveHostedGameEntryFx } from "~/cloud-game/fx/resolveHostedGameEntryFx";
import { transitionGameEntryFx } from "~/game-onboarding/fx/transitionGameEntryFx";
import { type IdSchema } from "~/game-value/schema/IdSchema";
import type { PackTitleTranslationsSchema } from "~/pack-translation/schema/PackTitleTranslationsSchema";
export namespace useHostedGameController {
	export interface Props {
		readonly packageId: IdSchema.Type;
		readonly newGame?: boolean;
		readonly returnToMyFn: () => void | Promise<void>;
	}
	export type State =
		| {
				readonly kind: "loading";
		  }
		| {
				readonly kind: "confirm-new";
				readonly packageId: string;
				readonly title: string;
				readonly titleTranslations?: PackTitleTranslationsSchema.Type;
		  }
		| {
				readonly kind: "welcome";
				readonly newGame: boolean;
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
		readonly navigation: GameMenuNavigation;
		readonly startFn: (newGame: boolean) => void;
		readonly enterFn: () => Promise<void>;
		readonly returnFromFailureFn: () => Promise<void>;
		readonly returnToMyFn: () => Promise<void>;
	}
}

/** React retains only adopted resource identity; the installed service owns all session transitions. */
export const useHostedGameController = ({
	packageId,
	newGame,
	returnToMyFn,
}: useHostedGameController.Props): useHostedGameController.Output => {
	const [state, setStateFn] = useState<useHostedGameController.State>({
		kind: "loading",
	});
	const navigateFn = useNavigate({
		from: "/my/game/$packageId",
	});
	const router = useRouter();
	// Consuming one-shot search must not retire this package session.
	const initialNewGame = useRef(newGame);
	const controllerRef = useRef<AbortController | null>(null);
	const sessionRef = useRef<createCloudGameSessionFx.Output | null>(null);
	const startPendingRef = useRef(false);
	const entryIntentRef = useRef<boolean | undefined>(undefined);
	const consumeResetIntentFn = useCallback(() => {
		return router.navigate({
			to: ".",
			replace: true,
			search: {},
		});
	}, [
		router,
	]);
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
			Effect.scoped(
				Effect.gen(function* () {
					const session = yield* createCloudGameSessionFx();
					sessionRef.current = session;
					yield* Effect.gen(function* () {
						if (initialNewGame.current) {
							const selected = yield* resolveHostedGameEntryFx({
								packageId,
							});
							if (selected.confirmNewGame) {
								setStateFn({
									kind: "confirm-new",
									packageId: selected.packageId,
									title: selected.title,
									titleTranslations: selected.titleTranslations,
								});
								yield* Effect.never;
								return;
							}
							yield* Effect.promise(consumeResetIntentFn);
						}
						if (!controller.signal.aborted) {
							entryIntentRef.current = false;
							setStateFn({
								kind: "welcome",
								newGame: false,
							});
						}
					}).pipe(
						Effect.catchCause((cause) =>
							Effect.sync(() => {
								if (!controller.signal.aborted) publishFailureFn(cause);
							}),
						),
					);
					// A rendered bootstrap failure retains its exact session until actual route departure.
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isSuccess(exit)) return;
			if (!controller.signal.aborted) publishFailureFn(exit.cause);
			else if (!Cause.hasInterruptsOnly(exit.cause))
				console.error("Cloud Game failed to close.", exit.cause);
		});
		return () => {
			controllerRef.current = null;
			sessionRef.current = null;
			entryIntentRef.current = undefined;
			controller.abort();
		};
	}, [
		packageId,
		consumeResetIntentFn,
		publishFailureFn,
	]);

	const startFn = useCallback(
		(newGame: boolean) => {
			const controller = controllerRef.current;
			const session = sessionRef.current;
			if (session === null) return;
			if (state.kind !== "confirm-new" || controller === null || startPendingRef.current)
				return;
			startPendingRef.current = true;
			setStateFn({
				kind: "loading",
			});
			void RendererRuntime.runPromiseExit(Effect.promise(consumeResetIntentFn), {
				signal: controller.signal,
			}).then((exit) => {
				if (controller.signal.aborted) return;
				if (Exit.isFailure(exit)) publishFailureFn(exit.cause);
				else {
					entryIntentRef.current = newGame;
					startPendingRef.current = false;
					setStateFn({
						kind: "welcome",
						newGame,
					});
				}
			});
		},
		[
			state,
			consumeResetIntentFn,
			publishFailureFn,
		],
	);
	const enterFn = useCallback(async () => {
		const controller = controllerRef.current;
		const session = sessionRef.current;
		const intent = entryIntentRef.current;
		if (
			controller === null ||
			controller.signal.aborted ||
			session === null ||
			intent === undefined
		)
			return;
		entryIntentRef.current = undefined;
		const exit = await RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				setStateFn({
					kind: "loading",
				});
				if (controller.signal.aborted) return yield* Effect.interrupt;
				const resource = yield* session.acquireFx(packageId, intent);
				yield* transitionGameEntryFx(() => {
					if (controller.signal.aborted || controllerRef.current !== controller) return;
					flushSync(() =>
						setStateFn({
							kind: "playing",
							resource,
						}),
					);
				});
			}),
			{
				signal: controller.signal,
			},
		);
		if (controller.signal.aborted) return;
		if (Exit.isFailure(exit)) publishFailureFn(exit.cause);
	}, [
		packageId,
		publishFailureFn,
	]);

	const returnToMyMenuFn = useCallback(async () => {
		await returnToMyFn();
	}, [
		returnToMyFn,
	]);
	const returnFromFailureFn = useCallback(async () => {
		const controller = controllerRef.current;
		const session = sessionRef.current;
		const location = router.state.location;
		if (controller === null || session === null) return;
		const canReturnFn = () =>
			!controller.signal.aborted &&
			router.state.location === location &&
			router.state.status !== "pending";
		if (!canReturnFn()) return;
		const exit = await RendererRuntime.runPromiseExit(session.discardFailedFx, {
			signal: controller.signal,
		});
		if (!canReturnFn()) return;
		if (Exit.isFailure(exit)) throw exit.cause;
		await returnToMyFn();
	}, [
		router,
		returnToMyFn,
	]);

	const resource = state.kind === "playing" ? state.resource : undefined;
	const navigation = useMemo<GameMenuNavigation>(() => {
		const readResourceFn = () => {
			if (resource === undefined) throw new Error("A playable Game is required.");
			return resource;
		};
		const runRouteCommandFn = async <Result>(
			operationFx: Effect.Effect<Result, unknown, GameEngineResourceFx>,
		) => {
			const controller = controllerRef.current;
			const session = sessionRef.current;
			if (controller === null || controller.signal.aborted || session === null) return;
			const exit = await RendererRuntime.runPromiseExit(session.runFx(operationFx), {
				signal: controller.signal,
			});
			if (controller.signal.aborted) return;
			if (Exit.isFailure(exit)) throw exit.cause;
			return exit.value;
		};
		const openPanelFn = (next: "settings" | "cheats") =>
			runRouteCommandFn(
				Effect.gen(function* () {
					const current = readResourceFn();
					yield* current.game.runFx(
						GameLoopFx.pipe(Effect.flatMap((loop) => loop.pause)),
					);
					yield* Effect.promise(() =>
						navigateFn({
							to:
								next === "settings"
									? "/my/game/$packageId/settings"
									: "/my/game/$packageId/cheats",
							params: {
								packageId: current.game.directory.packageId,
							},
							search: {},
						}),
					);
				}),
			);
		const reloadFn = async (
			operationFx: Effect.Effect<void, unknown, GameEngineResourceFx>,
			welcome = false,
		) => {
			const controller = controllerRef.current;
			const next = await runRouteCommandFn(
				Effect.gen(function* () {
					const current = readResourceFn();
					// Accepted destructive work settles in the service; this route owns only its continuation.
					yield* operationFx;
					setStateFn({
						kind: "loading",
					});
					if (welcome) {
						entryIntentRef.current = false;
						setStateFn({
							kind: "welcome",
							newGame: true,
						});
						return undefined;
					}
					return yield* Effect.exit(
						Effect.suspend(() => {
							const session = sessionRef.current;
							return session === null
								? Effect.interrupt
								: session.acquireFx(current.game.directory.packageId);
						}),
					);
				}),
			);
			if (next === undefined || controller === null || controller.signal.aborted) return;
			if (Exit.isFailure(next)) publishFailureFn(next.cause);
			else
				setStateFn({
					kind: "playing",
					resource: next.value,
				});
		};
		return {
			settingsFn: () => openPanelFn("settings"),
			cheatsFn: () => openPanelFn("cheats"),
			mainMenuFn: () =>
				runRouteCommandFn(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.releaseFx({
								resource: readResourceFn(),
							}),
						),
						Effect.andThen(Effect.promise(() => Promise.resolve(returnToMyFn()))),
					),
				),
			loadFn: (slot) =>
				reloadFn(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.restoreFx({
								resource: readResourceFn(),
								slot,
							}),
						),
					),
				),
			hardResetFn: () =>
				reloadFn(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.resetFx({
								resource: readResourceFn(),
							}),
						),
					),
					true,
				),
		};
	}, [
		resource,
		navigateFn,
		returnToMyFn,
		publishFailureFn,
	]);
	return {
		state,
		navigation,
		startFn,
		enterFn,
		returnFromFailureFn,
		returnToMyFn: returnToMyMenuFn,
	};
};
