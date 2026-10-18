import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "~/authentication/ui/LoginPage";
import { readPageHeadFn } from "~/site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/login/")({
	head: () => {
		const pageHead = readPageHeadFn(
			"/login",
			"Sign in — Serakki",
			"Sign in to your Serakki account with an email code. Play your games, access your licenses and continue creating in Studio.",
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
	component: LoginPage,
});
