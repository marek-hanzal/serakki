import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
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
	return (
		<MyCatalog
			catalogUrls={catalogUrls}
			fetchFn={useMyAuth().fetchFn}
		/>
	);
}
