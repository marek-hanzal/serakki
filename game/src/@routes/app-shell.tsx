import { createFileRoute } from "@tanstack/react-router";

/** A dedicated build target keeps the SPA shell independent of public and product pages. */
export const Route = createFileRoute("/app-shell")({
	component: () => null,
});
