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
						to="/my/dashboard/catalog"
					>
						Browse games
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
			<p>Explore the games available in the catalog.</p>
		</AccountNotice>
	),
});
