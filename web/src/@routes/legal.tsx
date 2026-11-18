import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
import stylesheetUrl from "~web/site-style/style/site.css?url";
export const Route = createFileRoute("/legal")({
	head: () => ({
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	component: lazy(() =>
		import("~web/legal-document/ui/LegalLayout").then((module) => ({
			default: module.LegalLayout,
		})),
	),
});
