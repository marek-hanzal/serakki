import { useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { RouteLease } from "~/application-shell/type/RouteLease";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { prepareHostedGameRouteFx } from "~/cloud-game/fx/prepareHostedGameRouteFx";
import type { HostedGameState } from "~/cloud-game/type/HostedGameState";
import { transitionGameEntryFx } from "~/game-onboarding/fx/transitionGameEntryFx";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

export namespace useHostedGameController {
	export interface Props {
		readonly packageId: string;
		readonly routeLease: RouteLease<prepareHostedGameRouteFx.Output>;
		readonly returnToMyFn: () => void | Promise<void>;
	}
	export interface Output {
		readonly state: HostedGameState;
		readonly navigation: GameMenuNavigation;
		readonly startFn: (newGame: boolean) => void;
		readonly enterFn: () => Promise<void>;
		readonly returnFromFailureFn: () => Promise<void>;
		readonly returnToMyFn: () => Promise<void>;
	}
}

/** The source route readies this session; React retains its Scope and publishes only prepared destinations. */
export const useHostedGameController = ({
	packageId,
	routeLease,
	returnToMyFn,
}: useHostedGameController.Props): useHostedGameController.Output => {
	const [state, setStateFn] = useState(routeLease.value.initialState);
	const [preparedLease, setPreparedLeaseFn] = useState(routeLease);
	if (preparedLease !== routeLease) {
		setPreparedLeaseFn(routeLease);
		setStateFn(routeLease.value.initialState);
	}
	const callbackLifetime = useMemo<{
		controller: AbortController | null;
	}>(
		() => ({
			controller: null,
		}),
		[
			routeLease,
		],
	);
	const router = useRouter();
	const controllerRef = useRef<AbortController | null>(null);
	const pendingRef = useRef(false);
	const { session, prepareEntryFx } = routeLease.value;
	const consumeResetIntentFn = useCallback(
		() =>
			router.navigate({
				to: ".",
				replace: true,
				search: {},
			}),
		[
			router,
		],
	);
	const publishFailureFn = useCallback((cause: Cause.Cause<unknown>) => {
		const failure = readExactCauseFailureFn(cause);
		setStateFn({
			kind: "failed",
			error: Option.isSome(failure) ? failure.value : cause,
		});
	}, []);

	useLayoutEffect(() => {
		const controller = new AbortController();
		pendingRef.current = false;
		controllerRef.current = controller;
		callbackLifetime.controller = controller;
		const releaseFx = RendererRuntime.runSync(routeLease.retainFx);
		if (routeLease.value.consumeNewGameIntent)
			void RendererRuntime.runPromiseExit(Effect.promise(consumeResetIntentFn), {
				signal: controller.signal,
			});
		const closeFn = () => {
			controller.abort();
			void RendererRuntime.runPromiseExit(routeLease.value.retireSessionFx).then((exit) => {
				if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
					console.error("Cloud Game failed to close.", exit.cause);
			});
		};
		const unsubscribeFn = router.subscribe("onBeforeNavigate", ({ toLocation }) => {
			const target = router
				.matchRoutes(toLocation.pathname, toLocation.search)
				.find((match) => match.routeId === "/my/game/$packageId");
			if (target?.params.packageId !== packageId) closeFn();
		});
		let revalidating = false;
		const unsubscribeResolvedFn = router.subscribe("onResolved", ({ toLocation }) => {
			if (revalidating || !controller.signal.aborted || controllerRef.current !== controller)
				return;
			const target = router
				.matchRoutes(toLocation.pathname, toLocation.search)
				.find((match) => match.routeId === "/my/game/$packageId");
			if (target?.params.packageId !== packageId) return;
			// A superseded departure can reuse this retained match; its closed Scope is never reusable.
			revalidating = true;
			void router.invalidate({
				filter: (match) =>
					match.routeId === "/my/game/$packageId" && match.params.packageId === packageId,
				sync: true,
			});
		});
		return () => {
			unsubscribeFn();
			unsubscribeResolvedFn();
			controllerRef.current = null;
			controller.abort();
			void RendererRuntime.runPromiseExit(releaseFx).then((exit) => {
				if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
					console.error("Cloud Game failed to close.", exit.cause);
			});
		};
	}, [
		routeLease,
		router,
		packageId,
		callbackLifetime,
		consumeResetIntentFn,
	]);

	const publishFx = useCallback(
		(next: HostedGameState, controller: AbortController) =>
			transitionGameEntryFx(() => {
				if (controller.signal.aborted || controllerRef.current !== controller) return;
				flushSync(() => setStateFn(next));
			}),
		[],
	);

	const startFn = useCallback(
		(newGame: boolean) => {
			const controller = callbackLifetime.controller;
			if (
				controller === null ||
				controller.signal.aborted ||
				state.kind !== "confirm-new" ||
				pendingRef.current
			)
				return;
			pendingRef.current = true;
			setStateFn({
				...state,
				pendingIntent: newGame,
			});
			void RendererRuntime.runPromiseExit(
				prepareEntryFx(newGame).pipe(Effect.flatMap((next) => publishFx(next, controller))),
				{
					signal: controller.signal,
				},
			).then((exit) => {
				if (controller.signal.aborted) return;
				pendingRef.current = false;
				if (Exit.isFailure(exit)) publishFailureFn(exit.cause);
			});
		},
		[
			state,
			callbackLifetime,
			prepareEntryFx,
			publishFx,
			publishFailureFn,
		],
	);

	const enterFn = useCallback(async () => {
		const controller = callbackLifetime.controller;
		if (
			controller === null ||
			controller.signal.aborted ||
			state.kind !== "welcome" ||
			pendingRef.current
		)
			return;
		pendingRef.current = true;
		const exit = await RendererRuntime.runPromiseExit(
			session.acquireFx(packageId, state.newGame).pipe(
				Effect.flatMap((resource) =>
					publishFx(
						{
							kind: "playing",
							resource,
						},
						controller,
					),
				),
			),
			{
				signal: controller.signal,
			},
		);
		if (controller.signal.aborted) return;
		pendingRef.current = false;
		if (Exit.isFailure(exit)) publishFailureFn(exit.cause);
	}, [
		packageId,
		state,
		callbackLifetime,
		session,
		publishFx,
		publishFailureFn,
	]);

	const returnToMyMenuFn = useCallback(async () => {
		const controller = callbackLifetime.controller;
		if (
			controller === null ||
			controller.signal.aborted ||
			controllerRef.current !== controller ||
			router.state.status === "pending"
		)
			return;
		await returnToMyFn();
	}, [
		callbackLifetime,
		router,
		returnToMyFn,
	]);
	const returnFromFailureFn = useCallback(async () => {
		const controller = callbackLifetime.controller;
		const location = router.state.location;
		if (controller === null) return;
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
		callbackLifetime,
		session,
		returnToMyFn,
	]);

	const resource = state.kind === "playing" ? state.resource : undefined;
	const navigation = useMemo<GameMenuNavigation>(() => {
		const readResourceFn = () => {
			if (resource === undefined) throw new Error("A playable Game is required.");
			return resource;
		};
		const runRouteCommandFn = async <Value>(
			operationFx: Effect.Effect<Value, unknown, GameEngineResourceFx>,
		) => {
			const controller = callbackLifetime.controller;
			if (controller === null || controller.signal.aborted) return;
			const exit = await RendererRuntime.runPromiseExit(session.runFx(operationFx), {
				signal: controller.signal,
			});
			if (controller.signal.aborted) return;
			if (Exit.isFailure(exit)) throw exit.cause;
			return exit.value;
		};
		const reloadFn = async (
			operationFx: Effect.Effect<void, unknown, GameEngineResourceFx>,
			welcome = false,
		) => {
			const controller = callbackLifetime.controller;
			if (controller === null) return;
			await runRouteCommandFn(
				Effect.gen(function* () {
					const current = readResourceFn();
					// The menu stays mounted; exact presentation retirement joins readers before this operation releases Game.
					yield* operationFx;
					const next = yield* Effect.exit(
						welcome
							? prepareEntryFx(false)
							: session.acquireFx(current.game.directory.packageId).pipe(
									Effect.map(
										(resource) =>
											({
												kind: "playing",
												resource,
											}) as const,
									),
								),
					);
					if (Exit.isFailure(next)) {
						if (!controller.signal.aborted) publishFailureFn(next.cause);
						return;
					}
					yield* publishFx(next.value, controller);
				}),
			);
		};
		return {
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
		callbackLifetime,
		session,
		prepareEntryFx,
		returnToMyFn,
		publishFailureFn,
		publishFx,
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
