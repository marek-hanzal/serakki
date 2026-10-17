import { createFileRoute } from "@tanstack/react-router";
import { RegistrationPage } from "~/registration/ui/RegistrationPage";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/register/")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/register",
			"Create your free account — Serakki",
			"Create your free Serakki account with an email link. Discover merge and crafting games, with no password to remember.",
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
