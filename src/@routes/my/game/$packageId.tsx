import { PackageRouteParamsSchema } from "~/application-shell/schema/PackageRouteParamsSchema";
import { createRouteLeaseFx } from "~/application-shell/fx/createRouteLeaseFx";
import { prepareHostedGameRouteFx } from "~/cloud-game/fx/prepareHostedGameRouteFx";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { Effect, Exit, Scope } from "effect";
import { GameSearchSchema } from "~/cloud-game/schema/GameSearchSchema";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { readHttpEntitlementsFx } from "~/entitlement/fx/readHttpEntitlementsFx";
import { MyProductAccessFailure } from "~/my/ui/MyProductAccessFailure";

export const Route = createFileRoute("/my/game/$packageId")({
	codeSplitGroupings: [],
	preload: false,
	gcTime: 0,
	staleTime: Infinity,
	shouldReload: false,
	validateSearch: GameSearchSchema,
	beforeLoad: async ({ context, abortController, params: { packageId }, search }) => {
		const exit = await Effect.runPromiseExit(
			readHttpEntitlementsFx(context.cloudAuth.fetchFn),
			{
				signal: abortController.signal,
			},
		);
		if (Exit.isFailure(exit)) throw exit.cause;
		const features = new Set(exit.value.map(({ feature }) => feature));
		const mini = packageId === "serakki-mini";
		if (!features.has(mini ? "mini" : "serakki"))
			throw redirect({
				to: mini ? "/my/mini/claim" : "/my/serakki/claim",
				replace: true,
			});
		// Only these base packs have a fixed content grant; other source/content admission stays on the backend.
		if (
			(mini || packageId === "serakki") &&
			!features.has(mini ? "serapack-mini" : "serapack-serakki")
		)
			throw new EntitlementError({
				reason: "forbidden",
			});
		await Effect.runPromise(context.cloudPreferencesFx, {
			signal: abortController.signal,
		});
		return {
			entryNewGame: search.newGame,
		};
	},
	loader: ({ context, params, abortController }) =>
		context.rendererRuntime.runPromise(
			createRouteLeaseFx(
				prepareHostedGameRouteFx(params.packageId, context.entryNewGame),
				abortController.signal,
			).pipe(Effect.provideService(Scope.Scope, context.documentScope)),
			{
				signal: abortController.signal,
			},
		),
	params: {
		parse: PackageRouteParamsSchema.decode,
		stringify: PackageRouteParamsSchema.encode,
	},
	component: lazyRouteComponent(
		createClientOnlyFn(() => import("~/cloud-game/ui/HostedGameApp")),
		"HostedGameApp",
	),
	errorComponent: MyProductAccessFailure,
});
