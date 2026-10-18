import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AccountNotice } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/register/check-email")({
	head: () => ({
		meta: [
			{
				title: "Confirm your email — Serakki",
			},
		],
	}),
	component: Notice,
});
function Notice() {
	return (
		<AccountNotice
			title={
				<>
					One more step.
					<br />
					<em className="text-accent-paper not-italic">Check your email.</em>
				</>
			}
			actions={
				<Link
					data-action="return to serakki"
					className={accountControlClassName.primary}
					to="/"
				>
					Back to Serakki
					<ArrowUpRight className={accountControlClassName.actionIcon} />
				</Link>
			}
		>
			<p className="m-0">Your account confirmation link is on its way.</p>
			<p className="m-0">
				Open it in any browser within 15 minutes to finish creating your account. Check spam
				if it hasn’t arrived.
			</p>
		</AccountNotice>
	);
}
