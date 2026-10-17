import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy, Suspense } from "react";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { MyCatalog as MyCatalogService } from "~/my/service/MyCatalog";

const MyCatalog = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyCatalog").then((module) => ({
			default: module.MyCatalog,
		})),
	),
);

export const Route = createFileRoute("/my/dashboard/catalog")({
	component: CatalogPage,
});

function CatalogPage() {
	const catalog = RendererRuntime.runSync(MyCatalogService);
	return (
		<Suspense fallback={<LoadingScreen />}>
			<MyCatalog catalog={catalog} />
		</Suspense>
	);
}
