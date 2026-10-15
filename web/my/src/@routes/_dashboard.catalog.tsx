import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
import { z } from "zod";
import { useMyAuth } from "../launcher/ui/MyAuthContext";

const MyCatalog = lazy(() =>
	import("../launcher/ui/MyCatalog").then((module) => ({
		default: module.MyCatalog,
	})),
);
const catalogUrls = z
	.array(z.url())
	.parse(JSON.parse(import.meta.env.VITE_SERAKKI_CATALOG_URLS ?? "[]"));

export const Route = createFileRoute("/_dashboard/catalog")({
	component: CatalogPage,
});

function CatalogPage() {
	return (
		<MyCatalog
			apiUrl={import.meta.env.VITE_SERAKKI_API_URL}
			catalogUrls={catalogUrls}
			fetchFn={useMyAuth().fetchFn}
		/>
	);
}
