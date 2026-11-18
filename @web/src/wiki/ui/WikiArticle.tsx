import { FileText, List } from "lucide-react";
import type { MDXContent } from "mdx/types";
import navigation from "../../../../wiki/navigation.json";
import { readWikiUrlFn } from "../fn/readWikiUrlFn";
import type { WikiDocument } from "../type/WikiDocument";

const pages = import.meta.glob<MDXContent>(
	[
		"../../../../wiki/**/*.md",
		"!../../../../wiki/_internal/**",
	],
	{
		eager: true,
		import: "default",
	},
);

export function WikiArticle({ document }: { readonly document: WikiDocument }) {
	const Content = pages[`../../../../wiki/${document.slug}.md`];
	const category = navigation.find((entry) =>
		entry.groups.some((group) => group.pages.some((page) => page.slug === document.slug)),
	);
	const group = category?.groups.find((entry) =>
		entry.pages.some((page) => page.slug === document.slug),
	);
	return (
		<div
			data-ui="WikiArticle"
			className="grid grid-cols-[minmax(0,1fr)_210px] gap-10 px-12 py-12 max-[1200px]:grid-cols-1 max-[900px]:px-6 max-[900px]:py-8"
		>
			<div className="min-w-0">
				<div className="mb-8 flex items-center justify-between gap-4 text-xs text-muted-paper">
					<span className="font-semibold tracking-widest uppercase">
						{category?.title ?? "Serakki"} / {group?.title ?? "Guide"}
					</span>
					<a
						href={`/wiki/${document.slug}.md`}
						className="flex shrink-0 items-center gap-1.5 hover:text-accent-paper"
					>
						<FileText className="size-3.5" />
						Markdown
					</a>
				</div>
				<article className="wiki-document max-w-[76ch]">
					<Content
						components={{
							a: ({ href, ...props }) => (
								<a
									{...props}
									href={readWikiUrlFn(href ?? "", document.slug)}
								/>
							),
							img: ({ src, ...props }) => (
								<img
									{...props}
									src={readWikiUrlFn(
										typeof src === "string" ? src : "",
										document.slug,
									)}
								/>
							),
						}}
					/>
				</article>
			</div>
			<aside className="min-w-0 max-[1200px]:row-start-1">
				<details
					open
					className="sticky top-26 max-h-[calc(100dvh_-_140px)] overflow-y-auto border-l border-border-paper pl-5 text-xs max-[1200px]:static max-[1200px]:max-h-55"
				>
					<summary className="mb-4 cursor-pointer list-none font-semibold text-ink">
						<List className="mr-2 inline-block size-3.5" />
						On this page
					</summary>
					<nav className="space-y-2.5 text-muted-paper">
						{document.toc
							.filter((section) => section.depth <= 3)
							.map((section) => (
								<a
									key={section.id}
									href={section.href}
									style={{
										paddingLeft: `${Math.max(0, section.depth - 2) * 12}px`,
									}}
									className="block leading-5 hover:text-accent-paper"
								>
									{section.value}
								</a>
							))}
					</nav>
				</details>
			</aside>
		</div>
	);
}
