import { Effect, Fiber, Layer, Scope } from "effect";
import { z } from "zod";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { MyCatalog } from "~/my/service/MyCatalog";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import type { AnyRouter } from "@tanstack/react-router";
import type { RootContext } from "~/application-shell/context/RootContext";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { CloudAccount } from "~/cloud-runtime/service/CloudAccount";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";
import { CloudRendererLayer } from "~/cloud-runtime/layer/CloudRendererLayer";
import { bootstrapHostedGameFx } from "~/cloud-game/fx/bootstrapHostedGameFx";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import { bootstrapRendererLifecycleFx } from "~/application-runtime/fx/bootstrapRendererLifecycleFx";
import { createDocumentRouteSessionFx } from "~/application-shell/fx/createDocumentRouteSessionFx";

/** Admission selects one document host; later cloud routes borrow the exact account and runtime. */
export const activateCloudDocumentFx = Effect.fn("activateCloudDocumentFx")(function* ({
	context,
	router,
}: {
	readonly context: RootContext;
	readonly router: AnyRouter;
}) {
	// Game and Studio share one lazy producer; route cancellation retires only its waiter.
	const cloudPreferencesFx = (yield* Effect.cached(
		Effect.forkIn(
			Effect.promise((signal) =>
				RendererRuntime.runPromise(bootstrapHostedGameFx(), {
					signal,
				}),
			),
			context.documentScope,
		),
	)).pipe(Effect.flatMap(Fiber.join));
	if (RendererRuntime.isInstalledFn())
		return {
			cloudAuth: yield* Effect.promise(() => RendererRuntime.runPromise(CloudAccount)),
			rendererRuntime: router.options.context.rendererRuntime,
			cloudPreferencesFx,
		};
	const scope = yield* Scope.fork(context.documentScope);
	const flushProjectsFx = Effect.tryPromise({
		try: () =>
			RendererRuntime.runPromise(
				Effect.flatMap(ProjectRepository, (repository) => repository.awaitIdleFx),
			),
		catch: (cause) => cause,
	});
	const auth = yield* createBrowserAuthFx({
		beforeSignOutFx: flushProjectsFx,
		requestLoginFn: ({ returnToCurrent }) => {
			if (!RendererRuntime.isInstalledFn()) return;
			const matches = router.getMatchedRoutes(router.state.location.pathname)[0];
			if (!matches.some((route) => route.id === "/my")) return;
			const welcome = returnToCurrent && matches.some((route) => route.id === "/my/welcome");
			const destinationReturn = welcome
				? RegistrationSearchSchema.parse(router.state.location.search).return
				: router.state.location.href;
			void router.navigate({
				to: welcome ? "/register/link-expired" : "/login",
				search: {
					return: returnToCurrent ? destinationReturn : undefined,
				},
				replace: true,
				reloadDocument: true,
			});
		},
		reloadFn: () => window.location.reload(),
	}).pipe(Effect.provideService(Scope.Scope, scope));
	yield* RendererRuntime.installFx(
		CloudRendererLayer("/api", auth.user.id, auth.fetchFn).pipe(
			Layer.provideMerge(
				Layer.effect(
					MyCatalog,
					createMyCatalogFx({
						fetchFn: auth.fetchFn,
						catalogUrls: z
							.array(z.url())
							.parse(JSON.parse(import.meta.env.VITE_SERAKKI_CATALOG_URLS ?? "[]")),
					}),
				),
			),
			Layer.provideMerge(Layer.succeed(CloudAccount, auth)),
		),
	);
	// LIFO retirement stops route producers, flushes with the admitted account, then aborts auth.
	yield* Scope.addFinalizer(
		scope,
		flushProjectsFx.pipe(
			Effect.catchCause((cause) =>
				Effect.logError(
					"Cloud project persistence failed while retiring the document.",
					cause,
				),
			),
		),
	);
	yield* Effect.promise((signal) =>
		RendererRuntime.runPromise(
			Effect.gen(function* () {
				yield* bootstrapTranslationFx({
					readPreferredLanguagesFn: async () => [
						...navigator.languages,
					],
				});
				yield* bootstrapRendererLifecycleFx();
			}),
			{
				signal,
			},
		),
	);
	const rendererRuntime = yield* createDocumentRouteSessionFx({
		context,
		router,
		retireCommandsFx: RendererRuntime.retireCommandsFx,
	}).pipe(Effect.provideService(Scope.Scope, scope));
	return {
		cloudAuth: auth,
		rendererRuntime,
		cloudPreferencesFx,
	};
});
