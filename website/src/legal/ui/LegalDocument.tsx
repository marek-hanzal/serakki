import type { ReactNode } from "react";
import type { LegalSection } from "../type/LegalSection";
import "../style/legal-document.css";

interface Props {
	readonly title: string;
	readonly metadata: ReactNode;
	readonly summary: string;
	readonly sections: readonly LegalSection[];
	readonly footer: ReactNode;
}

export function LegalDocument({ title, metadata, summary, sections, footer }: Props) {
	return (
		<div className="paper">
			<article
				data-ui="LegalDocument"
				className="wrap section legal-document"
			>
				<h1>{title}</h1>
				{metadata}
				<p className="legal-summary">{summary}</p>
				<nav className="legal-contents">
					{sections.map((section) => (
						<a
							key={section.id}
							href={`#${section.id}`}
						>
							{section.title}
						</a>
					))}
				</nav>
				{sections.map((section) => (
					<section
						key={section.id}
						id={section.id}
						className="legal-section"
					>
						<h2>{section.title}</h2>
						{section.paragraphs.map((paragraph) => (
							<p key={paragraph}>{paragraph}</p>
						))}
						{section.items && (
							<ul>
								{section.items.map((item) => (
									<li key={item}>{item}</li>
								))}
							</ul>
						)}
						{section.links && (
							<p className="legal-references">
								{section.links.map((link) => (
									<a
										key={link.href}
										href={link.href}
									>
										{link.label}
									</a>
								))}
							</p>
						)}
					</section>
				))}
				<p className="legal-contact">{footer}</p>
			</article>
		</div>
	);
}
