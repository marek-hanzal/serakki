import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "~/authentication/ui/LoginPage";

export const Route = createFileRoute("/login/")({
	component: LoginPage,
});
