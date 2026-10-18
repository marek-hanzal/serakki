import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice, accountNoticeTitle } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/login/link-expired")({
	head: () => ({
		meta: [
			{
				title: "Request a fresh link — Serakki",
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
			title={accountNoticeTitle.expired}
			actions={
				<>
					<Link
						data-action="request new sign-in link"
						className={accountControlClassName.primary}
						to="/login"
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Request a new sign-in link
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
				That sign-in link is invalid, has expired, or has already been used.
			</p>
			<p className="m-0">Enter your email again and we’ll send a fresh sign-in link.</p>
		</AccountNotice>
	);
}
