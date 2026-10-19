import { createFileRoute } from "@tanstack/react-router";
import { RegistrationPage } from "~/registration/ui/RegistrationPage";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/register/")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/register",
			"Create your free account — Serakki",
			"Create your free Serakki account with an email code. Claim Mini and step into a world of curious creatures and unexpected interactions.",
		);
		return {
			...pageHead,
			meta: [
				...pageHead.meta,
				{
					name: "robots",
					content: "index, follow",
				},
			],
		};
	},
	component: RegistrationPage,
});
