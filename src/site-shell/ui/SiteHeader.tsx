import { ArrowUpRight, Sparkle } from "lucide-react";
import { Link, useHydrated, useLocation } from "@tanstack/react-router";
import { homeProductFacts } from "~/site-home/constant/homeProductFacts";
import { PlaytestNotice } from "~/playtest/ui/PlaytestNotice";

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
			className="absolute inset-x-0 top-0 z-10 h-(--site-header-height) font-body text-muted [view-transition-name:serakki-site-header]"
			data-ui="SiteHeader"
		>
			{/* @PLAYTEST Remove this banner together with the reserved public-header heights. */}
			<PlaytestNotice className="h-[52px] max-[1280px]:h-[96px]" />
			<div className="mx-auto grid h-[142px] w-[1200px] grid-cols-[minmax(0,1fr)_auto] grid-rows-[40px_30px] gap-x-5 gap-y-3.5 px-10 pt-8 pb-[26px] max-[1280px]:h-[120px] max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:grid-rows-[40px_24px] max-[1280px]:gap-x-3 max-[1280px]:gap-y-2.5 max-[1280px]:px-0 max-[1280px]:pt-5">
				<Link
					className="flex h-10 w-[140px] items-center gap-[7px] font-display text-[30px] leading-10 font-bold tracking-[-1.5px] whitespace-nowrap max-[1280px]:w-[110px] max-[1280px]:text-[27px]"
					to="/"
				>
					Serakki
					<Sparkle className="mt-0.5 size-[18px] shrink-0 self-start fill-current text-accent" />
				</Link>
				<nav className="flex h-7 items-center self-center gap-6 text-[14px] leading-7 font-semibold whitespace-nowrap max-[1280px]:gap-3 max-[1280px]:text-[12px]">
					<Link
						className="data-[status=active]:text-accent"
						to="/register"
						search={search}
						activeOptions={{
							includeSearch: false,
						}}
					>
						Create account
					</Link>
					<Link
						className="data-[status=active]:text-accent"
						to="/login"
						search={search}
						activeOptions={{
							includeSearch: false,
						}}
					>
						Sign in
						<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
					</Link>
				</nav>
				<div className="col-span-full flex h-[30px] gap-3.5 text-[18px] leading-[30px] font-semibold max-[1280px]:h-6 max-[1280px]:gap-2.5 max-[1280px]:text-[13px] max-[1280px]:leading-6">
					{homeProductFacts.playActions.map((action) => (
						<span
							key={action}
							className="first:font-bold first:text-accent"
						>
							{action}
						</span>
					))}
				</div>
			</div>
		</header>
	);
}
