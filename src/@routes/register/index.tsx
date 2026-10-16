import { createFileRoute } from "@tanstack/react-router";
import { RegistrationPage } from "~/registration/ui/RegistrationPage";

export const Route = createFileRoute("/register/")({
	component: RegistrationPage,
});
