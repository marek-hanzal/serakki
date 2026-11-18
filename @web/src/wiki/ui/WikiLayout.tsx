import { ClientOnly, Link, Outlet } from "@tanstack/react-router";
import { BookOpen, ArrowUpRight } from "lucide-react";
import navigation from "../../../../wiki/navigation.json";

export function WikiLayout() {
	return (
		<div
			data-ui="Wiki"
			className="min-h-screen bg-paper font-body text-ink"
		>
			<header className="sticky top-0 z-20 flex h-18 items-center justify-between gap-6 border-b border-border-dark bg-canvas px-8 text-paper">
				<div className="flex items-center gap-5">
					<Link
						to="/"
						className="font-display text-[28px] font-bold tracking-[-1.3px]"
					>
						Serakki<span className="text-accent">.</span>
					</Link>
					<span className="h-5 border-l border-border-dark" />
					<Link
						to="/wiki"
						className="flex items-center gap-2 text-sm font-semibold"
					>
						<BookOpen className="size-4 text-accent" />
						Wiki
					</Link>
				</div>
				<a
					href="/"
					className="flex items-center gap-2 text-xs text-muted"
				>
					Back to Serakki
					<ArrowUpRight className="size-3.5" />
				</a>
			</header>
			<div className="mx-auto grid max-w-400 grid-cols-[260px_minmax(0,1fr)] max-[900px]:grid-cols-1">
				<aside
					data-ui="WikiNavigation"
					className="sticky top-18 h-[calc(100dvh_-_72px)] overflow-y-auto border-r border-border-paper p-6 max-[900px]:static max-[900px]:h-auto max-[900px]:border-r-0 max-[900px]:border-b"
				>
					<div className="mb-7">
						<ClientOnly>
							<pagefind-modal-trigger placeholder="Search the wiki…" />
							<pagefind-modal />
						</ClientOnly>
					</div>
					<nav className="space-y-7 max-[900px]:grid max-[900px]:grid-cols-2 max-[900px]:gap-5 max-[900px]:space-y-0">
						{navigation.map((category) => (
							<div key={category.title}>
								<p className="mb-3 text-[11px] font-bold tracking-[0.13em] text-ink uppercase">
									{category.title}
								</p>
								{category.groups.map((group) => (
									<div
										key={group.title}
										className="mb-5"
									>
										<p className="mb-2 text-[10px] font-semibold tracking-[0.08em] text-muted-paper uppercase">
											{group.title}
										</p>
										<div className="ml-1 border-l border-border-paper pl-2">
											{group.pages.map(({ slug, title }) => (
												<Link
													key={slug}
													to={slug === "index" ? "/wiki" : "/wiki/$"}
													activeOptions={{
														exact: true,
													}}
													params={{
														_splat: slug,
													}}
													className="block rounded-lg px-3 py-1.5 text-[13px] leading-5 text-muted-paper hover:bg-ink/4 data-[status=active]:bg-accent-paper/10 data-[status=active]:font-semibold data-[status=active]:text-accent-paper"
												>
													{title}
												</Link>
											))}
										</div>
									</div>
								))}
							</div>
						))}
					</nav>
					<p className="mt-10 border-t border-border-paper pt-4 text-[11px] leading-5 text-muted-paper">
						Play. Make. Experiment.
					</p>
				</aside>
				<main className="min-w-0">
					<Outlet />
				</main>
			</div>
		</div>
	);
}
