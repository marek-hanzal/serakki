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
					<em>Check your email.</em>
				</>
			}
			actions={
				<Link
					className="registration-submit"
					to="/"
				>
					Back to Serakki
					<ArrowUpRight />
				</Link>
			}
		>
			<p>Your account confirmation link is on its way.</p>
			<p>
				Open it in this browser within 15 minutes to finish creating your account. Check
				spam if it hasn’t arrived.
			</p>
		</AccountNotice>
	);
}
