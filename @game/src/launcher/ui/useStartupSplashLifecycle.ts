// long-file: 362 lines; one splash lifecycle: startup warmup, renderer visibility, the minimum display interval, skip, retry and main-menu admission share one owner activity flag and navigation ref.
import { RegistryContext, useAtomRef, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Cause, Effect, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo } from "react";
import { match, P } from "ts-pattern";

import { RendererLifecycleOwnerAtom } from "~/renderer/atom/RendererLifecycleOwnerAtom";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { RendererLifecycleUnavailableError } from "~/renderer/error/RendererLifecycleUnavailableError";
import { completeLauncherSplashAtom } from "~/launcher/atom/completeLauncherSplashAtom";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherLogoReadyAtom } from "~/launcher/atom/LauncherLogoReadyAtom";
import { retryLauncherStartupAtom } from "~/launcher/atom/retryLauncherStartupAtom";

const minimumSplashMs = 5_000;

type StartupSplashContent =
	| {
			readonly kind: "loading";
	  }
	| {
			readonly kind: "failure";
			readonly message: string;
	  }
	| {
			readonly kind: "prompt";
	  };

// `backdrop` precedes the logo decode: the scene sizes the logo intrinsically and must not mount.
type StartupSplashView =
	| {
			readonly kind: "backdrop";
	  }
	| {
			readonly kind: "loading";
	  }
	| {
			readonly kind: "failure";
			readonly message: string;
	  }
	| {
			readonly kind: "scene";
			readonly content: StartupSplashContent;
	  };

export namespace useStartupSplashLifecycle {
	export interface Output {
		readonly skipFn: () => void;
		readonly retryFn: () => void;
		readonly view: StartupSplashView;
	}
}

/** Owns one lifecycle's visibility and admission; Router settlement may outlive the splash. */
export const useStartupSplashLifecycle = (): useStartupSplashLifecycle.Output => {
	const registry = useContext(RegistryContext);
	const startup = useAtomValue(LauncherStartupAtom);
	const visualReady = useAtomValue(LauncherLogoReadyAtom);
	const lifecycle = useAtomValue(RendererLifecycleOwnerAtom);
	const completeSplashFn = useAtomSet(completeLauncherSplashAtom);
	const retryStartupFn = useAtomSet(retryLauncherStartupAtom);
	const router = useRouter();
	const routePending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const owner = useMemo(
		() => ({
			active: false,
			navigation: AtomRef.make<AsyncResult.AsyncResult<void, unknown>>(AsyncResult.initial()),
		}),
		[
			registry,
			router,
			lifecycle,
		],
	);
	const navigation = useAtomRef(owner.navigation);
	useEffect(() => {
		if (!AsyncResult.isSuccess(startup) || startup.waiting) return;
		// Router owns the same loader/cache used by entry; no second saves/catalog snapshot.
		// Actual navigation remains the admission and error boundary if warmup fails.
		void router.preloadRoute({
			to: "/main-menu",
		});
	}, [
		router,
		startup,
	]);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	// Each lifecycle borrows its own Atom scope; refresh and retirement cannot publish into a successor.
	const visibilityAtom = useMemo(() => {
		const visibilityFx: Effect.Effect<number, unknown> =
			lifecycle?.waitUntilVisibleFx ?? Effect.fail(new RendererLifecycleUnavailableError());
		return Atom.make(visibilityFx).pipe(Atom.setIdleTTL(0));
	}, [
		lifecycle,
	]);
	const visibility = useAtomValue(visibilityAtom);
	const splashReady = AsyncResult.isSuccess(visibility) && !visibility.waiting && visualReady;
	// Even an immediately visible replacement starts its own presentation interval.
	const minimumAtom = useMemo(
		() =>
			Atom.make(
				splashReady
					? Effect.sleep(minimumSplashMs).pipe(Effect.as(true))
					: Effect.succeed(false),
			).pipe(Atom.setIdleTTL(0)),
		[
			splashReady,
			lifecycle,
		],
	);
	const minimum = useAtomValue(minimumAtom);
	const minimumSplashComplete = AsyncResult.isSuccess(minimum) && minimum.value;
	const admitsFn = useCallback(
		() =>
			owner.active &&
			registry.get(RendererLifecycleOwnerAtom) === lifecycle &&
			router.state.status !== "pending" &&
			router.matchRoutes(router.state.location).some((route) => route.routeId === "/_app/"),
		[
			owner,
			registry,
			lifecycle,
			router,
		],
	);
	const completeFn = useCallback(() => {
		if (!admitsFn() || owner.navigation.value.waiting) return false;
		const currentStartup = registry.get(LauncherStartupAtom);
		const currentVisibility = registry.get(visibilityAtom);
		if (!AsyncResult.isSuccess(currentStartup) || currentStartup.waiting) return false;
		if (!AsyncResult.isSuccess(currentVisibility) || currentVisibility.waiting) return false;
		if (!registry.get(LauncherLogoReadyAtom)) return false;
		const source = router.state.location;
		const pending = AsyncResult.initial<void, unknown>(true);
		owner.navigation.set(pending);
		void (async () => {
			let settled: AsyncResult.AsyncResult<void, unknown>;
			try {
				await router.navigate({
					to: "/main-menu",
					replace: true,
				});
				settled = AsyncResult.success(undefined);
			} catch (error) {
				settled = AsyncResult.failure(Cause.isCause(error) ? error : Cause.fail(error));
			}
			if (
				registry.get(RendererLifecycleOwnerAtom) !== lifecycle ||
				owner.navigation.value !== pending
			)
				return;
			// Reaching Main Menu completes the global fact even after this splash unmounts.
			// A canceled/superseded request, requested URL or replacement lifecycle is insufficient.
			if (
				AsyncResult.isSuccess(settled) &&
				router.state.status === "idle" &&
				router.state.matches.some(
					(route) =>
						route.routeId === "/_app/_launcher/main-menu" && route.status === "success",
				)
			)
				completeSplashFn();
			if (!owner.active) return;
			owner.navigation.set(
				router.state.location === source && router.state.status !== "pending"
					? settled
					: AsyncResult.success(undefined),
			);
		})();
		return true;
	}, [
		admitsFn,
		owner,
		registry,
		visibilityAtom,
		router,
		lifecycle,
		completeSplashFn,
	]);

	useEffect(() => {
		if (!minimumSplashComplete || owner.navigation.value._tag !== "Initial") return;
		completeFn();
	}, [
		minimumSplashComplete,
		startup,
		splashReady,
		routePending,
		owner,
		completeFn,
	]);
	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.repeat || !admitsFn()) return;
			if (completeFn()) event.preventDefault();
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		admitsFn,
		completeFn,
	]);
	const retryFn = useCallback(() => {
		if (!admitsFn() || owner.navigation.value.waiting) return;
		const currentVisibility = registry.get(visibilityAtom);
		if (AsyncResult.isFailure(currentVisibility) && !currentVisibility.waiting) {
			registry.refresh(visibilityAtom);
			return;
		}
		if (AsyncResult.isFailure(owner.navigation.value)) {
			completeFn();
			return;
		}
		const currentStartup = registry.get(LauncherStartupAtom);
		if (AsyncResult.isFailure(currentStartup) && !currentStartup.waiting) retryStartupFn();
	}, [
		admitsFn,
		owner,
		registry,
		visibilityAtom,
		completeFn,
		retryStartupFn,
	]);
	const visibilityFailure =
		AsyncResult.isFailure(visibility) && !visibility.waiting
			? readExactCauseFailureFn(visibility.cause)
			: Option.none();
	if (
		AsyncResult.isFailure(visibility) &&
		!visibility.waiting &&
		Option.isNone(visibilityFailure)
	)
		throw visibility.cause;
	const visibilityError = Option.getOrNull(visibilityFailure);
	const navigationError = AsyncResult.isFailure(navigation)
		? Option.getOrElse(readExactCauseFailureFn(navigation.cause), () => navigation.cause)
		: null;

	const lifecycleError = visibilityError ?? navigationError;
	const settledStartupFailure = startup._tag === "Failure" && !startup.waiting;
	const startupFailure = settledStartupFailure
		? readExactCauseFailureFn(startup.cause)
		: Option.none();
	if (settledStartupFailure && Option.isNone(startupFailure)) throw startup.cause;
	const startupFailureMessage = Option.match(startupFailure, {
		onNone: () => "",
		onSome: (failure) => (failure instanceof Error ? failure.message : String(failure)),
	});
	const startupContent = match(startup)
		.returnType<StartupSplashContent>()
		.with(
			{
				waiting: true,
			},
			{
				_tag: "Initial",
			},
			() => ({
				kind: "loading",
			}),
		)
		.with(
			{
				_tag: "Failure",
			},
			() => ({
				kind: "failure",
				message: startupFailureMessage,
			}),
		)
		.with(
			{
				_tag: "Success",
			},
			() => ({
				kind: navigation.waiting ? "loading" : "prompt",
			}),
		)
		.exhaustive();
	const content: StartupSplashContent =
		lifecycleError === null
			? startupContent
			: {
					kind: "failure",
					message:
						lifecycleError instanceof Error
							? lifecycleError.message
							: String(lifecycleError),
				};

	const view = match({
		visibilityError,
		startup,
		visualReady,
		splashReady,
	})
		.returnType<StartupSplashView>()
		.with(
			{
				visibilityError: P.not(null),
			},
			({ visibilityError }) => ({
				kind: "failure",
				message:
					visibilityError instanceof Error
						? visibilityError.message
						: String(visibilityError),
			}),
		)
		.with(
			{
				startup: {
					_tag: "Failure",
					waiting: false,
				},
				visualReady: false,
			},
			() => ({
				kind: "failure",
				message: startupFailureMessage,
			}),
		)
		.with(
			{
				splashReady: true,
			},
			() => ({
				kind: "scene",
				content,
			}),
		)
		.with(
			{
				visualReady: false,
			},
			() => ({
				kind: "backdrop",
			}),
		)
		.otherwise(() => ({
			kind: "loading",
		}));

	return {
		skipFn: completeFn,
		view,
		retryFn,
	};
};
