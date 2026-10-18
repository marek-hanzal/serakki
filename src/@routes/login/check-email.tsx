import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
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
					<em className="text-accent-paper not-italic">is in your inbox.</em>
				</>
			}
			actions={
				<>
					<Link
						data-action="sign in with another email"
						className={accountControlClassName.primary}
						to="/login"
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Use another email
						<ArrowUpRight className={accountControlClassName.actionIcon} />
					</Link>
					<Link
						data-action="return to serakki"
						className={accountControlClassName.secondary}
						to="/"
					>
						Back to Serakki
					</Link>
				</>
			}
		>
			<p className="m-0">
				If an account exists for that email, a sign-in link is on its way.
			</p>
			<p className="m-0">
				Open it in this browser within 15 minutes. Check spam if it hasn’t arrived.
			</p>
		</AccountNotice>
	);
}
