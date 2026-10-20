import { Effect, Exit, Option } from "effect";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy, Suspense } from "react";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyCheckoutSearchSchema } from "~/my/schema/MyCheckoutSearchSchema";
import { reconcileMyCheckoutReturnFx } from "~/my/fx/reconcileMyCheckoutReturnFx";
import { serakkiRouteAdmissionFx } from "~/my/fx/serakkiRouteAdmissionFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";

const MySerakkiHome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MySerakkiHome").then((module) => ({
			default: module.MySerakkiHome,
		})),
	),
);

export const Route = createFileRoute("/my/serakki/home")({
	preload: false,
	validateSearch: MyCheckoutSearchSchema,
	beforeLoad: (input) =>
		createClientOnlyFn(async () => {
			const exit = await input.context.rendererRuntime.runPromiseExit(
				reconcileMyCheckoutReturnFx(input.search.checkout).pipe(
					Effect.andThen(serakkiRouteAdmissionFx),
				),
				{
					signal: input.abortController.signal,
				},
			);
			if (Exit.isFailure(exit)) throw exit.cause;
			if (Option.isNone(exit.value))
				throw redirect({
					to: "/my/serakki/claim",
					replace: true,
				});
			if (input.search.checkout === "complete")
				throw redirect({
					to: "/my/serakki/claim/welcome",
					replace: true,
				});
			return exit.value.value;
		})(),
	head: () => ({
		meta: [
			{
				title: "Home — Serakki",
			},
		],
	}),
	component: createClientOnlyFn(() => (
		<Suspense fallback={<LoadingScreen />}>
			<MySerakkiHome catalog={RendererRuntime.runSync(MyCatalog)} />
		</Suspense>
	)),
});
