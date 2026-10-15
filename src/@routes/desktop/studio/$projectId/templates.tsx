import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/templates")({
	component: Outlet,
});
