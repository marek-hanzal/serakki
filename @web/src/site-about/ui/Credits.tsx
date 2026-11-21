import { ArrowUpRight } from "lucide-react";
import { SiteShell } from "~web/site-shell/ui/SiteShell";

export function Credits() {
	return (
		<SiteShell>
			<article
				data-ui="Credits"
				className="mx-auto w-page max-w-200 py-section max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:py-12.5"
			>
				<h1 className="mb-8">Credits</h1>
				<p className="max-w-[680px] text-muted">
					Created by Marek Hanzal. Authorship and direction of the architecture, code and
					product are mine, with help from these tools and resources.
				</p>
				<dl className="mt-12 grid grid-cols-2 gap-x-12 gap-y-8 max-[600px]:grid-cols-1">
					<div className="border-t border-border-dark pt-5">
						<dt className="mb-2 text-muted">Game assets</dt>
						<dd className="m-0 text-xl font-semibold text-paper">
							<a href="https://openai.com/">
								GPT Images 2.5{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>
						</dd>
					</div>
					<div className="border-t border-border-dark pt-5">
						<dt className="mb-2 text-muted">Music</dt>
						<dd className="m-0 text-xl font-semibold text-paper">
							<a href="https://suno.com/">
								Suno{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>
						</dd>
					</div>
					<div className="border-t border-border-dark pt-5">
						<dt className="mb-2 text-muted">Development assistance</dt>
						<dd className="m-0 text-xl font-semibold text-paper">
							<a href="https://openai.com/">
								GPT 5.4–5.6, 6-Sol, 6.1-Sol &amp; Astra{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>
						</dd>
					</div>
					<div className="border-t border-border-dark pt-5">
						<dt className="mb-2 text-muted">Some sound effects</dt>
						<dd className="m-0 text-xl font-semibold text-paper">
							<a href="https://mixkit.co/">
								Mixkit{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>{" "}
							&amp;{" "}
							<a href="https://kenney.nl/">
								Kenney{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>
						</dd>
					</div>
					<div className="border-t border-border-dark pt-5">
						<dt className="mb-2 text-muted">Open-source software</dt>
						<dd className="m-0 text-xl font-semibold text-paper">
							<a href="/licenses/THIRD-PARTY-NOTICES.txt">Third-party notices</a>
						</dd>
					</div>
				</dl>
			</article>
		</SiteShell>
	);
}
