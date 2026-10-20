import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { lazy, Suspense } from "react";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyCheckoutSearchSchema } from "~/my/schema/MyCheckoutSearchSchema";
import { reconcileMyCheckoutReturnFx } from "~/my/fx/reconcileMyCheckoutReturnFx";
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
	beforeLoad: ({ context, abortController, search }) =>
		createClientOnlyFn(async () => {
			const grants = await context.rendererRuntime.runPromise(
				Effect.gen(function* () {
					yield* reconcileMyCheckoutReturnFx(search.checkout);
					const catalog = yield* MyCatalog;
					return yield* catalog.readEntitlementsFx;
				}),
				{
					signal: abortController.signal,
				},
			);
			if (!grants.some(({ feature }) => feature === "serakki"))
				throw redirect({
					to: "/my/serakki/claim",
					replace: true,
				});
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
