import { ArrowUpRight } from "lucide-react";
import { Link, useHydrated, useLocation } from "@tanstack/react-router";
import { homeProductFacts } from "~/site-home/config/homeProductFacts";

/** One prerendered header owns public-page geometry; hydration changes only return links. */
export function SiteHeader() {
	const returnTo = useLocation({
		select: (location) => location.search.return,
	});
	const hydrated = useHydrated();
	const search = {
		return: hydrated && typeof returnTo === "string" ? returnTo : undefined,
	};
	return (
		<header
			className="site-header"
			data-ui="SiteHeader"
		>
			<Link
				className="site-brand"
				to="/"
			>
				Serakki<span>✦</span>
			</Link>
			<nav className="site-header-navigation">
				<Link
					to="/register"
					search={search}
					activeOptions={{
						includeSearch: false,
					}}
				>
					Create account
				</Link>
				<Link
					to="/login"
					search={search}
					activeOptions={{
						includeSearch: false,
					}}
				>
					Sign in
					<ArrowUpRight className="site-link-arrow" />
				</Link>
			</nav>
			<div className="site-header-actions">
				{homeProductFacts.playActions.map((action) => (
					<span key={action}>{action}</span>
				))}
			</div>
		</header>
	);
}
