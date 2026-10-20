import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy, Suspense } from "react";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyCheckoutSearchSchema } from "~/my/schema/MyCheckoutSearchSchema";
import { reconcileMyCheckoutReturnFx } from "~/my/fx/reconcileMyCheckoutReturnFx";
import { serakkiRouteAdmission } from "~/my/route/serakkiRouteAdmission";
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
			await input.context.rendererRuntime.runPromise(
				reconcileMyCheckoutReturnFx(input.search.checkout),
				{
					signal: input.abortController.signal,
				},
			);
			const admitted = await serakkiRouteAdmission.beforeLoad(input);
			if (input.search.checkout === "complete")
				throw redirect({
					to: "/my/serakki/claim/welcome",
					replace: true,
				});
			return admitted;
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
