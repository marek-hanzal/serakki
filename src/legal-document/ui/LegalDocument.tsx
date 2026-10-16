import type { ReactNode } from "react";
import { Download } from "lucide-react";
import ReactMarkdown, { type Components } from "react-markdown";
import type { LegalDocumentContent } from "~/legal-document/type/LegalDocumentContent";

interface Props {
	readonly document: LegalDocumentContent;
	readonly source: string;
	readonly versionLabel: string;
	readonly footer: ReactNode;
}

const markdownComponents: Components = {
	a: ({ children, href }) => (
		<a
			className="underline underline-offset-3 hover:text-link-hover"
			href={href}
		>
			{children}
		</a>
	),
	p: ({ children }) => <p className="mb-5">{children}</p>,
	blockquote: ({ children }) => (
		<blockquote className="text-[19px] text-ink">{children}</blockquote>
	),
	ul: ({ children }) => <ul className="list-disc pl-6">{children}</ul>,
	li: ({ children }) => <li className="my-3">{children}</li>,
};

export function LegalDocument({ document, source, versionLabel, footer }: Props) {
	return (
		<div className="bg-paper text-ink">
			<article
				data-ui="LegalDocument"
				className="mx-auto w-page max-w-200 py-section max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:py-12.5"
			>
				<h1 className="m-0 font-display text-[clamp(36px,5vw,64px)] leading-[1.06] font-bold tracking-[-0.045em]">
					{document.title}
				</h1>
				<div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
					<p className="m-0 text-sm leading-[1.65] text-muted-paper">
						{versionLabel} {document.version}
					</p>
					<a
						className="inline-flex items-center gap-2 text-[15px] text-accent-paper underline underline-offset-3 hover:text-link-hover"
						href={`/legal/${source}`}
						download={`Serakki-${document.version}-${source}`}
					>
						<Download className="size-4.5 shrink-0" />
						Download
					</a>
				</div>
				<div className="text-[15px] text-muted-paper">
					<ReactMarkdown
						skipHtml
						components={markdownComponents}
					>
						{document.preamble}
					</ReactMarkdown>
				</div>
				<nav className="mt-8 mb-12 grid gap-2 text-[15px]">
					{document.sections.map((section) => (
						<a
							key={section.id}
							className="underline underline-offset-3 hover:text-link-hover"
							href={`#${section.id}`}
						>
							{section.title}
						</a>
					))}
				</nav>
				{document.sections.map((section) => (
					<section
						key={section.id}
						id={section.id}
						className="mt-9"
					>
						<h2 className="m-0 mb-4.5 font-display text-[28px] leading-[1.2] font-bold tracking-[-0.045em]">
							{section.title}
						</h2>
						<ReactMarkdown
							skipHtml
							components={markdownComponents}
						>
							{section.markdown}
						</ReactMarkdown>
					</section>
				))}
				<p className="mt-10 mb-0 border-t border-border-paper pt-6">{footer}</p>
			</article>
		</div>
	);
}
