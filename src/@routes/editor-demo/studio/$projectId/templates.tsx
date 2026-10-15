import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/templates")({
	component: Outlet,
});
