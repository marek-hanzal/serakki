import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/_launcher")({
	component: Outlet,
});
