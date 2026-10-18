import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice, accountNoticeTitle } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/register/link-expired")({
	head: () => ({
		meta: [
			{
				title: "Request a fresh confirmation — Serakki",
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
						data-action="request new confirmation link"
						className={accountControlClassName.primary}
						to="/register"
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Request a new confirmation link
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
				That confirmation link is invalid, has expired, or has already been used.
			</p>
			<p className="m-0">Enter your email again and we’ll send a fresh confirmation link.</p>
		</AccountNotice>
	);
}
