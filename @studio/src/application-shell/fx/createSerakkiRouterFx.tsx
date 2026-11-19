import { isMatching, P } from "ts-pattern";
import {
	createRouter,
	type RouteComponent,
	type AnyRoute,
	type Router,
} from "@tanstack/react-router";
import { Effect, Fiber, Scope } from "effect";
import { disposeRendererDocumentFx } from "~/application-runtime/fx/disposeRendererDocumentFx";
import { type RootContext } from "~studio/application-shell/context/RootContext";
import { resolveRouteViewTransitionTypesFx } from "~studio/application-shell/fx/resolveRouteViewTransitionTypesFx";

type RouteActivationFx<Tree extends AnyRoute, A> = (props: {
	context: RootContext;
	router: Router<Tree, "never", false>;
}) => Effect.Effect<A, unknown>;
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
	<Tree extends AnyRoute>(
		context: Pick<RootContext, "rendererRuntime"> &
			Partial<Pick<RootContext, "documentScope">> & {
				readonly routeTree: Tree;
				readonly pendingComponent: RouteComponent;
				readonly activateDesktopFx?: RouteActivationFx<
					Tree,
					{
						readonly rendererRuntime: RootContext["rendererRuntime"];
					}
				>;
				readonly activateStudioDemoFx?: RouteActivationFx<
					Tree,
					{
						readonly demoProjectId: string;
						readonly rendererRuntime: RootContext["rendererRuntime"];
					}
				>;
				readonly waitForVisibleArtworkFx?: () => Effect.Effect<void>;
			},
	) =>
		Effect.sync(() => {
			const documentScope = context.documentScope ?? Scope.makeUnsafe();
			const supportsTypedViewTransitions =
				typeof window !== "undefined" &&
				typeof window.CSS?.supports === "function" &&
				window.CSS.supports("selector(:active-view-transition-type(serakki))");
			const activateFx = <A,>(activationFx: RouteActivationFx<Tree, A> | undefined) =>
				Effect.runSync(
					Effect.cached(
						Effect.forkIn(
							Effect.suspend(
								() =>
									activationFx?.({
										context: routeContext,
										router,
									}) ?? Effect.die(new Error("The route is outside this host.")),
							),
							documentScope,
						),
					),
				).pipe(Effect.flatMap(Fiber.join));
			const routeContext: RootContext = {
				rendererRuntime: context.rendererRuntime,
				documentScope,
				documentRetirementFx: Effect.runSync(
					Effect.cached(Effect.forkDetach(disposeRendererDocumentFx(documentScope))),
				).pipe(Effect.flatMap(Fiber.join)),
				studioDemoActivationFx: activateFx(context.activateStudioDemoFx),
				desktopActivationFx: activateFx(context.activateDesktopFx),
			};
			const router = createRouter({
				routeTree: context.routeTree,
				context: routeContext,
				defaultPreload: "intent",
				defaultPendingComponent: context.pendingComponent,
				defaultPendingMs: 1_000,
				defaultViewTransition: supportsTypedViewTransitions
					? {
							types: ({
								fromLocation,
								toLocation,
								pathChanged,
							}): Array<string> | false =>
								Effect.runSync(
									resolveRouteViewTransitionTypesFx({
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
				scrollToTopSelectors: [
					'[data-scroll-restoration-id="studio-artwork-list"]',
					'[data-scroll-restoration-id="studio-item-list"]',
					'[data-scroll-restoration-id="studio-item-type-picker"]',
					'[data-scroll-restoration-id="studio-section-page"]',
				],
			});
			// Product navigation retains its presented route until the target is ready.
			// Game actions keep their callsite while work settles, then commit the prepared destination.
			for (const route of Object.values<AnyRoute>(router.routesById)) {
				if (
					/^\/desktop(?:\/|$)/.test(route.id) &&
					route.options.pendingComponent === undefined
				)
					route.options.pendingMs = Infinity;
			}

			const waitForVisibleArtworkFx = context.waitForVisibleArtworkFx;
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
					return startRouterViewTransitionFn(async () => {
						await updateFn();
						if (
							waitForVisibleArtworkFx !== undefined &&
							supportsTypedViewTransitions &&
							document.documentElement.matches(
								":active-view-transition-type(serakki-site)",
							)
						) {
							await Effect.runPromise(waitForVisibleArtworkFx());
						}
					});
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
