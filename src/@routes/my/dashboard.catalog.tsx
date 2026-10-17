import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { z } from "zod";
import { useMyAuth } from "~/my/ui/MyAuthContext";

const MyCatalog = lazy(() =>
	import("~/my/ui/MyCatalog").then((module) => ({
		default: module.MyCatalog,
	})),
);
const catalogUrls = z
	.array(z.url())
	.parse(JSON.parse(import.meta.env.VITE_SERAKKI_CATALOG_URLS ?? "[]"));

export const Route = createFileRoute("/my/dashboard/catalog")({
	component: CatalogPage,
});

function CatalogPage() {
	const auth = useMyAuth();
	return (
		<Suspense fallback={<LoadingScreen />}>
			<MyCatalog
				userId={auth.user.id}
				catalogUrls={catalogUrls}
				fetchFn={auth.fetchFn}
			/>
		</Suspense>
	);
}
