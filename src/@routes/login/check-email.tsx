import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/login/check-email")({
	head: () => ({
		meta: [
			{
				title: "Check your email — Serakki",
			},
		],
	}),
	component: Notice,
});
function Notice() {
	const search = Route.useSearch();
	const hydrated = useHydrated();
	return (
		<AccountNotice
			title={
				<>
					Your way back
					<br />
					<em>is in your inbox.</em>
				</>
			}
			actions={
				<>
					<Link
						className="registration-submit"
						to="/login"
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Use another email
						<ArrowUpRight />
					</Link>
					<Link
						className="account-secondary"
						to="/"
					>
						Back to Serakki
					</Link>
				</>
			}
		>
			<p>If an account exists for that email, a sign-in link is on its way.</p>
			<p>Open it in this browser within 15 minutes. Check spam if it hasn’t arrived.</p>
		</AccountNotice>
	);
}
