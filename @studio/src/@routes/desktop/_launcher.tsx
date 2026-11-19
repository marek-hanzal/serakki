import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/_launcher")({
	component: Outlet,
});
