import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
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
					<em className="text-accent-paper not-italic">Make it yours.</em>
				</>
			}
			actions={
				<>
					<Link
						className={accountControlClassName.primary}
						to="/my/dashboard/catalog"
					>
						Browse games
						<ArrowUpRight className={accountControlClassName.actionIcon} />
					</Link>
					<Link
						className={accountControlClassName.secondary}
						to="/my/dashboard"
					>
						Open Serakki Hub
					</Link>
				</>
			}
		>
			<p className="m-0">Your email is confirmed and your account is ready.</p>
			<p className="m-0">Explore the games available in the catalog.</p>
		</AccountNotice>
	),
});
