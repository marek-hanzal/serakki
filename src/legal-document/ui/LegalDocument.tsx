import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import type { LegalDocumentContent } from "~/legal-document/type/LegalDocumentContent";
import "~/legal-document/style/legal-document.css";

interface Props {
	readonly document: LegalDocumentContent;
	readonly versionLabel: string;
	readonly footer: ReactNode;
}

export function LegalDocument({ document, versionLabel, footer }: Props) {
	return (
		<div className="paper">
			<article
				data-ui="LegalDocument"
				className="wrap section legal-document"
			>
				<h1>{document.title}</h1>
				<p className="legal-version">
					{versionLabel} {document.version}
				</p>
				<ReactMarkdown skipHtml>{document.preamble}</ReactMarkdown>
				<nav className="legal-contents">
					{document.sections.map((section) => (
						<a
							key={section.id}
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
						className="legal-section"
					>
						<h2>{section.title}</h2>
						<ReactMarkdown skipHtml>{section.markdown}</ReactMarkdown>
					</section>
				))}
				<p className="legal-contact">{footer}</p>
			</article>
		</div>
	);
}
