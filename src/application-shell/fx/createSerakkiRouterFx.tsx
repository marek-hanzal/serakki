import { createRouter, createMemoryHistory, type RouteComponent } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect, Fiber, Scope } from "effect";
import { disposeRendererDocumentFx } from "~/application-runtime/fx/disposeRendererDocumentFx";
import { routeTree } from "~/_route";
import { type RootContext } from "~/application-shell/context/RootContext";
import { resolveRouteViewTransitionTypesFx } from "~/application-shell/fx/resolveRouteViewTransitionTypesFx";
import { waitForVisibleArtworkFx } from "~/site-artwork/fx/waitForVisibleArtworkFx";
const isSkippedViewTransitionFn = (error: unknown) =>
	typeof error === "object" &&
	error !== null &&
	"name" in error &&
	(error.name === "AbortError" ||
		error.name === "InvalidStateError" ||
		error.name === "TimeoutError");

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
	(
		context: Pick<RootContext, "rendererRuntime"> &
			Partial<Pick<RootContext, "documentScope">> & {
				readonly pendingComponent: RouteComponent;
			},
	) =>
		Effect.sync(() => {
			const documentScope = context.documentScope ?? Scope.makeUnsafe();
			const supportsTypedViewTransitions =
				typeof window !== "undefined" &&
				typeof window.CSS?.supports === "function" &&
				window.CSS.supports("selector(:active-view-transition-type(serakki))");
			const routeContext: RootContext = {
				rendererRuntime: context.rendererRuntime,
				documentScope,
				documentRetirementFx: Effect.runSync(
					Effect.cached(Effect.forkDetach(disposeRendererDocumentFx(documentScope))),
				).pipe(Effect.flatMap(Fiber.join)),
				cloudActivationFx: Effect.runSync(
					Effect.cached(
						Effect.forkIn(
							Effect.promise(
								createClientOnlyFn(
									() => import("~/renderer-bootstrap/fx/activateCloudDocumentFx"),
								),
							).pipe(
								Effect.flatMap(({ activateCloudDocumentFx }) =>
									activateCloudDocumentFx({
										context: routeContext,
										router,
									}),
								),
							),
							documentScope,
						),
					),
				).pipe(Effect.flatMap(Fiber.join)),
				studioDemoActivationFx: Effect.runSync(
					Effect.cached(
						Effect.forkIn(
							Effect.promise(
								createClientOnlyFn(
									() =>
										import(
											"~/renderer-bootstrap/fx/activateStudioDemoDocumentFx"
										),
								),
							).pipe(
								Effect.flatMap(({ activateStudioDemoDocumentFx }) =>
									activateStudioDemoDocumentFx({
										context: routeContext,
										router,
									}),
								),
							),
							documentScope,
						),
					),
				).pipe(Effect.flatMap(Fiber.join)),
				desktopActivationFx: Effect.runSync(
					Effect.cached(
						Effect.forkIn(
							Effect.promise(
								createClientOnlyFn(
									() =>
										import("~/renderer-bootstrap/fx/activateDesktopDocumentFx"),
								),
							).pipe(
								Effect.flatMap(({ activateDesktopDocumentFx }) =>
									activateDesktopDocumentFx({
										context: routeContext,
										router,
									}),
								),
							),
							documentScope,
						),
					),
				).pipe(Effect.flatMap(Fiber.join)),
			};
			const router = createRouter({
				routeTree,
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
			for (const route of Object.values(router.routesById)) {
				if (
					/^\/(?:desktop|my)(?:\/|$)/.test(route.id) &&
					route.options.pendingComponent === undefined
				)
					route.options.pendingMs = Infinity;
			}

			if (
				typeof window !== "undefined" &&
				router
					.getMatchedRoutes(router.parseLocation(router.history.location).pathname)[0]
					.some((route) => route.id === "/studio-demo")
			) {
				router.update({
					context: routeContext,
					history: createMemoryHistory({
						initialEntries: [
							router.history.location.href,
						],
					}),
				});
			}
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
