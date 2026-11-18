import changelogHtml from "../../../../CHANGELOG.md?html";
import { SiteShell } from "~web/site-shell/ui/SiteShell";

export function ChangelogPage() {
	return (
		<SiteShell>
			<div className="bg-paper text-ink">
				<article
					data-ui="Changelog"
					className="site-document mx-auto w-page max-w-200 py-section max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:py-12.5"
				>
					<h1>Changelog</h1>
					<div
						dangerouslySetInnerHTML={{
							__html: changelogHtml,
						}}
					/>
				</article>
			</div>
		</SiteShell>
	);
}
