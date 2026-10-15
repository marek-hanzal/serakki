import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/templates")({
	component: Outlet,
});
