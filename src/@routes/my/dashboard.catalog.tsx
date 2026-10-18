import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy, Suspense } from "react";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { MyCatalog as MyCatalogService } from "~/my/service/MyCatalog";
import { MyCatalogAtom } from "~/my/atom/MyCatalogAtom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Effect } from "effect";
import { z } from "zod";

const MyCatalog = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyCatalog").then((module) => ({
			default: module.MyCatalog,
		})),
	),
);

export const Route = createFileRoute("/my/dashboard/catalog")({
	validateSearch: z.object({
		checkout: z
			.enum([
				"complete",
				"cancelled",
			])
			.optional()
			.catch(undefined),
	}),
	loaderDeps: ({ search }) => search,
	loader: ({ context, deps }) =>
		createClientOnlyFn(() => {
			if (deps.checkout === undefined) return;
			// A return marker invalidates presentation only. Ownership still requires a fresh admitted read.
			context.rendererRuntime.runSync(
				Effect.gen(function* () {
					const catalog = yield* MyCatalogService;
					const registry = yield* AtomRegistry.AtomRegistry;
					yield* catalog.invalidateFx;
					yield* Effect.sync(() => registry.refresh(MyCatalogAtom(catalog)));
				}),
			);
		})(),
	component: CatalogPage,
});

function CatalogPage() {
	const catalog = RendererRuntime.runSync(MyCatalogService);
	const { checkout } = Route.useSearch();
	return (
		<Suspense fallback={<LoadingScreen />}>
			<MyCatalog
				key={checkout ?? "catalog"}
				catalog={catalog}
				initialChannel={checkout === undefined ? undefined : "public"}
			/>
		</Suspense>
	);
}
