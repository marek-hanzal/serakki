import type { ReactNode } from "react";
import { Download } from "lucide-react";

interface Props {
	readonly children: ReactNode;
	readonly source: string;
	readonly footer: ReactNode;
}

export function LegalDocument({ children, source, footer }: Props) {
	return (
		<div className="bg-paper text-ink">
			<article
				data-ui="LegalDocument"
				className="site-document mx-auto w-page max-w-200 py-section max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:py-12.5"
			>
				<div>{children}</div>
				<a
					className="mt-10 inline-flex items-center gap-2"
					href={`/legal/${source}`}
					download={source}
				>
					<Download className="size-4.5 shrink-0" />
					Download Markdown
				</a>
				<p className="mt-10 mb-0 border-t border-border-paper pt-6">{footer}</p>
			</article>
		</div>
	);
}
