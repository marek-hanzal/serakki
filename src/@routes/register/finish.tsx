import { createFileRoute } from "@tanstack/react-router";
import { RegistrationFinish } from "~/registration/ui/RegistrationFinish";

export const Route = createFileRoute("/register/finish")({
	head: () => ({
		meta: [
			{
				title: "Finishing your account — Serakki",
			},
		],
	}),
	component: RegistrationFinish,
});
