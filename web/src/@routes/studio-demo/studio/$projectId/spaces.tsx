import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/spaces")({
	component: Outlet,
});
