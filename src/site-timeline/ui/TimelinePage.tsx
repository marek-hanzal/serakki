import { Gamepad2, GitCommitHorizontal, Megaphone, PackageOpen, Wrench } from "lucide-react";
import { SiteShell } from "~/site-shell/ui/SiteShell";
import { projectTimeline } from "../constant/projectTimeline";

const timelineIcons = {
	start: GitCommitHorizontal,
	development: Wrench,
	announcement: Megaphone,
	release: PackageOpen,
	// @PLAYTEST Retain this icon for the historical milestone after current-phase copy changes.
	playtest: Gamepad2,
};

/** All entries are static document content; the public shell owns navigation. */
export function TimelinePage() {
	return (
		<SiteShell>
			<article
				data-ui="ProjectTimeline"
				className="relative mx-auto w-[min(880px,100%_-_80px)] pt-12 pb-24 max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:pt-9 max-[1280px]:pb-14"
			>
				<h1 className="mb-12 text-[56px] tracking-[-0.055em] max-[1280px]:mb-9 max-[1280px]:text-[42px]">
					Timeline<span className="text-accent">.</span>
				</h1>
				<ol className="m-0 list-none p-0">
					{projectTimeline.map((entry) => {
						const EntryIcon = timelineIcons[entry.kind];
						return (
							<li
								key={entry.title}
								data-phase={entry.phase}
								className="group relative pb-8 pl-20 last:pb-0 before:pointer-events-none before:absolute before:top-9 before:-bottom-9 before:left-7 before:w-px before:bg-border-accent last:before:hidden max-[1280px]:pl-0 max-[1280px]:before:hidden"
							>
								<div className="rounded-[20px_48px_20px_20px] px-7 py-6 group-data-[phase=current]:bg-paper group-data-[phase=current]:text-ink group-data-[phase=planned]:bg-accent/6 max-[1280px]:rounded-[16px_32px_16px_16px] max-[1280px]:px-4 max-[1280px]:py-5">
									<div className="relative flex h-6 items-center">
										<div className="absolute top-1/2 -left-27 z-10 grid size-14 -translate-y-1/2 place-items-center rounded-full border border-border-accent bg-canvas text-accent group-data-[phase=planned]:border-dashed group-data-[phase=current]:bg-accent group-data-[phase=current]:text-paper max-[1280px]:hidden">
											<EntryIcon
												className="size-7"
												strokeWidth={1.6}
											/>
										</div>
										<time
											dateTime={entry.date}
											className="text-[11px] leading-tight font-bold tracking-[0.12em] uppercase text-accent group-data-[phase=current]:text-accent-paper"
										>
											{entry.label}
										</time>
									</div>
									<h2 className="mt-3 mb-0 text-[30px] leading-[1.15] tracking-[-0.04em] max-[1280px]:text-[25px]">
										{entry.title}
									</h2>
									<p className="mt-3 mb-0 text-base leading-[1.75] text-muted group-data-[phase=current]:text-muted-paper max-[1280px]:text-[15px]">
										{entry.story}
									</p>
								</div>
							</li>
						);
					})}
				</ol>
			</article>
		</SiteShell>
	);
}
