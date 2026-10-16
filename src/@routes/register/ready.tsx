import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AccountNotice } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/register/ready")({
	head: () => ({
		meta: [
			{
				title: "Your account is ready — Serakki",
			},
		],
	}),
	component: () => (
		<AccountNotice
			title={
				<>
					You’re in.
					<br />
					<em>Make it yours.</em>
				</>
			}
			actions={
				<>
					<Link
						className="registration-submit"
						to="/my/claim/$license"
						params={{
							license: "serakki-mini",
						}}
					>
						Claim Serakki Mini
						<ArrowUpRight />
					</Link>
					<Link
						className="account-secondary"
						to="/my/dashboard"
					>
						Open My Serakki
					</Link>
				</>
			}
		>
			<p>Your email is confirmed and your account is ready.</p>
			<p>Start with Serakki Mini. It’s free to add to your account.</p>
		</AccountNotice>
	),
});
