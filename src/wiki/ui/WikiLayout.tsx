import { Link, Outlet } from "@tanstack/react-router";
import { BookOpen, Search, X, ArrowUpRight } from "lucide-react";
import { useMemo, useState } from "react";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useDebouncedSearchQuery } from "~/ui/ui/useDebouncedSearchQuery";
import { wikiCatalog } from "../constant/wikiCatalog";
import { readWikiSearchCandidatesFn } from "../fn/readWikiSearchCandidatesFn";

function readPreviewFn(text: string, query: string): string {
	const term = query.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
	const position = text.toLowerCase().indexOf(term);
	const start = Math.max(0, position - 65);
	return `${start > 0 ? "…" : ""}${text.slice(start, start + 240)}${text.length > start + 240 ? "…" : ""}`;
}

export function WikiLayout() {
	const [query, setQueryFn] = useState("");
	const searchQuery = useDebouncedSearchQuery(query.trim());
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: readWikiSearchCandidatesFn(wikiCatalog.documents),
			}),
		[],
	);
	const searching = searchQuery !== "";
	const results = useMemo(
		() => (searchQuery === "" ? [] : searchFn(searchQuery)),
		[
			searchFn,
			searchQuery,
		],
	);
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
						Knowledge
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
					<div className="relative mb-7">
						<Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-paper" />
						<input
							type="search"
							placeholder="Search everything…"
							value={query}
							onChange={(event) => setQueryFn(event.currentTarget.value)}
							className="h-11 w-full rounded-lg border border-border-paper bg-white/45 pr-8 pl-9 text-[13px] outline-none placeholder:text-muted-paper focus:border-accent-paper"
						/>
						{query !== "" && (
							<button
								type="button"
								data-action="clear wiki search"
								onClick={() => setQueryFn("")}
								title="Clear search"
								className="absolute top-3 right-2.5 text-muted-paper"
							>
								<X className="size-4" />
							</button>
						)}
					</div>
					<nav className="space-y-7 max-[900px]:grid max-[900px]:grid-cols-2 max-[900px]:gap-5 max-[900px]:space-y-0">
						{wikiCatalog.navigation.map((category) => (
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
													onClick={() => setQueryFn("")}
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
						Studio workflows.
						<br />
						Engine reference.
						<br />
						One shared library.
					</p>
				</aside>
				<main className="min-w-0">
					{searching ? (
						<div
							data-ui="WikiSearchResults"
							className="mx-auto max-w-230 px-12 py-12 max-[900px]:px-6"
						>
							<p className="mb-3 text-xs font-semibold tracking-widest text-accent-paper uppercase">
								Search the library
							</p>
							<h1 className="mb-4 font-display text-4xl">
								Results for “{searchQuery}”
							</h1>
							<p className="mb-8 text-sm text-muted-paper">
								{results.length} matching sections across{" "}
								{wikiCatalog.documents.length} documents
								{results.length > 20 ? "; showing the first 20" : ""}.
							</p>
							{results.slice(0, 20).map(({ document, section }) => (
								<Link
									key={`${document.slug}#${section.id}`}
									to="/wiki/$"
									params={{
										_splat: document.slug,
									}}
									hash={section.id}
									onClick={() => setQueryFn("")}
									className="mb-3 block rounded-xl border border-border-paper bg-white/30 p-5 hover:border-accent-paper/45"
								>
									<p className="mb-2 text-[11px] text-muted-paper">
										{document.slug.split("/")[0]} /{" "}
										{section.path.slice(0, -1).join(" / ") || document.title}
									</p>
									<p className="mb-2 text-lg font-semibold text-accent-paper">
										{section.title}
									</p>
									<p className="m-0 text-sm leading-6 text-muted-paper">
										{readPreviewFn(section.text, searchQuery)}
									</p>
								</Link>
							))}
							{results.length === 0 && (
								<p className="text-muted-paper">
									Try a Studio term such as Production, Counter, Condition, or
									Space.
								</p>
							)}
						</div>
					) : (
						<Outlet />
					)}
				</main>
			</div>
		</div>
	);
}
