import {
	createRouter,
	type AnyRoute,
	type RouteComponent,
	type Router,
} from "@tanstack/react-router";
import { Effect, Fiber, Scope } from "effect";
import { isMatching, P } from "ts-pattern";
import { disposeRendererDocumentFx } from "~/application-runtime/fx/disposeRendererDocumentFx";
import type { RootContext } from "~/application-shell/context/RootContext";

export namespace createSerakkiRouterFx {
	export interface Props<Tree extends AnyRoute, Activation extends RootContext.Activation> {
		readonly routeTree: Tree;
		readonly rendererRuntime: RootContext["rendererRuntime"];
		readonly documentScope?: Scope.Closeable;
		readonly pendingComponent: RouteComponent;
		/**
		 * `_app` routes without their own pending component keep the presented route until the target is ready;
		 * otherwise they show `pendingComponent` after the default delay.
		 */
		readonly retainAppRoutes: boolean;
		readonly scrollToTopSelectors?: ReadonlyArray<string>;
		/** Each application names its own visual routes; `false` skips the view transition. */
		readonly resolveViewTransitionTypesFx: (props: {
			readonly fromMatches?: ReadonlyArray<{
				readonly routeId: string;
				readonly params: Record<string, unknown>;
			}>;
			readonly toMatches: ReadonlyArray<{
				readonly routeId: string;
				readonly params: Record<string, unknown>;
			}>;
			readonly pathChanged: boolean;
		}) => Effect.Effect<Array<string> | false>;
		/**
		 * Runs after each router update handed to a native view transition, before the new state is captured.
		 * Only documents that support typed view transitions run it.
		 */
		readonly afterViewTransitionUpdateFx?: () => Effect.Effect<void>;
		/** The document's one host activation; without it every `_app` admission dies outside this host. */
		readonly activateDocumentFx?: (props: {
			readonly context: RootContext<Activation>;
			readonly router: Router<Tree, "never", false>;
		}) => Effect.Effect<Activation, unknown>;
	}
}

const isSkippedViewTransitionFn = (error: unknown) =>
	isMatching(
		{
			name: P.union("AbortError", "InvalidStateError", "TimeoutError"),
		},
		error,
	);

const observeSkippedViewTransitionFn = (transition: ViewTransition) => {
	void transition.ready.catch((error: unknown) => {
		if (!isSkippedViewTransitionFn(error)) throw error;
	});
};

/**
 * Creates one request/document router around an explicit renderer-runtime context.
 * Routes may borrow that authority; router or React lifetime must not recreate it.
 */
export const createSerakkiRouterFx = Effect.fn("createSerakkiRouterFx")(
	<Tree extends AnyRoute, Activation extends RootContext.Activation>(
		props: createSerakkiRouterFx.Props<Tree, Activation>,
	) =>
		Effect.sync(() => {
			const documentScope = props.documentScope ?? Scope.makeUnsafe();
			const supportsTypedViewTransitions =
				typeof window !== "undefined" &&
				typeof window.CSS?.supports === "function" &&
				window.CSS.supports("selector(:active-view-transition-type(serakki))");
			const routeContext: RootContext<Activation> = {
				rendererRuntime: props.rendererRuntime,
				documentScope,
				documentRetirementFx: Effect.runSync(
					Effect.cached(Effect.forkDetach(disposeRendererDocumentFx(documentScope))),
				).pipe(Effect.flatMap(Fiber.join)),
				documentActivationFx: Effect.runSync(
					Effect.cached(
						Effect.forkIn(
							Effect.suspend(
								() =>
									props.activateDocumentFx?.({
										context: routeContext,
										router,
									}) ?? Effect.die(new Error("The route is outside this host.")),
							),
							documentScope,
						),
					),
				).pipe(Effect.flatMap(Fiber.join)),
			};
			const router = createRouter({
				routeTree: props.routeTree,
				context: routeContext,
				defaultPreload: "intent",
				defaultPendingComponent: props.pendingComponent,
				defaultPendingMs: 1_000,
				defaultViewTransition: supportsTypedViewTransitions
					? {
							types: ({
								fromLocation,
								toLocation,
								pathChanged,
							}): Array<string> | false =>
								Effect.runSync(
									props.resolveViewTransitionTypesFx({
										fromMatches:
											fromLocation === undefined
												? undefined
												: router.matchRoutes(
														fromLocation.pathname,
														fromLocation.search,
													),
										toMatches: router.matchRoutes(
											toLocation.pathname,
											toLocation.search,
										),
										pathChanged,
									}),
								),
						}
					: false,
				scrollRestoration: true,
				scrollToTopSelectors: props.scrollToTopSelectors && [
					...props.scrollToTopSelectors,
				],
			});
			// Product navigation retains its presented route until the target is ready.
			// Game actions keep their callsite while work settles, then commit the prepared destination.
			if (props.retainAppRoutes)
				for (const route of Object.values<AnyRoute>(router.routesById)) {
					if (
						/^\/_app(?:\/|$)/.test(route.id) &&
						route.options.pendingComponent === undefined
					)
						route.options.pendingMs = Infinity;
				}

			const afterViewTransitionUpdateFx = supportsTypedViewTransitions
				? props.afterViewTransitionUpdateFx
				: undefined;
			const startRouterViewTransitionFn = router.startViewTransition.bind(router);
			router.startViewTransition = (updateFn) => {
				if (
					typeof document === "undefined" ||
					typeof document.startViewTransition !== "function"
				) {
					return startRouterViewTransitionFn(updateFn);
				}
				const startNativeViewTransitionFn = document.startViewTransition;
				const ownStartViewTransition = Object.getOwnPropertyDescriptor(
					document,
					"startViewTransition",
				);
				const guardedStartViewTransitionFn: typeof document.startViewTransition = (
					...args: Parameters<typeof document.startViewTransition>
				) => {
					const transition = Reflect.apply(startNativeViewTransitionFn, document, args);
					observeSkippedViewTransitionFn(transition);
					return transition;
				};
				Object.defineProperty(document, "startViewTransition", {
					configurable: true,
					value: guardedStartViewTransitionFn,
				});
				try {
					return startRouterViewTransitionFn(
						afterViewTransitionUpdateFx === undefined
							? updateFn
							: async () => {
									await updateFn();
									await Effect.runPromise(afterViewTransitionUpdateFx());
								},
					);
				} finally {
					if (document.startViewTransition === guardedStartViewTransitionFn) {
						if (ownStartViewTransition === undefined) {
							Reflect.deleteProperty(document, "startViewTransition");
						} else {
							Object.defineProperty(
								document,
								"startViewTransition",
								ownStartViewTransition,
							);
						}
					}
				}
			};
			return router;
		}),
);
