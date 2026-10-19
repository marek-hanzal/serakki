import { ArrowRight, ArrowUpRight, Download, MessagesSquare, Play, SquarePlay } from "lucide-react";
import { readDesktopDownloadPlatformsFn } from "~/desktop-download/fn/readDesktopDownloadPlatformsFn";
import { DesktopDownloadButton } from "~/desktop-download/ui/DesktopDownloadButton";
import { LinuxGlyph } from "~/site-download/ui/LinuxGlyph";
import { siteIdentity } from "~/site-head/config/siteIdentity";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";
import { MyMiniLayout } from "./MyMiniLayout";

const communityCards = [
	{
		label: "Discord",
		description: "Ideas, questions and discoveries.",
		url: siteIdentity.discord,
		action: "join serakki discord",
		icon: MessagesSquare,
	},
	{
		label: "YouTube",
		description: "See what’s taking shape.",
		url: siteIdentity.youtube,
		action: "watch serakki on youtube",
		icon: SquarePlay,
	},
] as const;

/** The handwritten Mini entry selects its exact Game; downloads retain fresh server admission. */
export function MyMiniSerapacks() {
	return (
		<MyMiniLayout contentClassName="block py-12">
			<div
				className="w-full"
				data-ui="MyMiniSerapacks"
			>
				<header className="mb-8">
					<h1 className="text-5xl font-bold tracking-tight">Your Serapacks.</h1>
				</header>
				<div className="grid grid-cols-3 gap-5">
					<ArtworkCardLink
						data-action="play mini"
						to="/my/game/$packageId/board"
						params={{
							packageId: "serakki-mini",
						}}
						search={{}}
						preload={false}
						className="hover:border-accent"
						label="Serakki Mini"
						description="Your next discovery is waiting."
						artwork={
							<span className="relative isolate flex h-48 w-full flex-col items-center justify-center gap-6">
								<span className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/10 blur-2xl" />
								<span className="-rotate-6 text-7xl font-bold italic tracking-[-0.07em] text-accent">
									Mini.
								</span>
								<Play className="size-7 fill-current text-accent" />
							</span>
						}
					/>
					{communityCards.map(({ label, description, url, action, icon: Icon }) => (
						<ArtworkCardLink
							key={label}
							data-action={action}
							to={url}
							target="_blank"
							rel="noopener noreferrer"
							preload={false}
							className="hover:border-accent"
							label={label}
							description={description}
							artwork={
								<span className="relative isolate grid h-48 w-full place-items-center text-muted group-hover:text-accent">
									<span className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/8 blur-2xl" />
									<Icon
										className="size-20"
										strokeWidth={1.25}
									/>
								</span>
							}
							details={<ArrowUpRight className="mb-1 size-5 shrink-0 text-accent" />}
						/>
					))}
				</div>
				<section
					className="mt-12 border-t border-line pt-8"
					data-ui="MyMiniDownloads"
				>
					<h2 className="text-2xl font-bold tracking-tight">Take Mini with you.</h2>
					<p className="mt-2 text-sm text-muted">
						The same adventure, ready to play offline.
					</p>
					<div className="mt-6 grid grid-cols-3 gap-5">
						{readDesktopDownloadPlatformsFn("mini").map((platform) => (
							<div
								key={platform.id}
								className="min-w-0"
							>
								<DesktopDownloadButton
									file={platform.file}
									variant="card"
									className="group block min-h-32 w-full rounded-xl border border-line-strong bg-surface-raised/60 p-4 text-left hover:border-accent hover:bg-surface-raised"
								>
									<span className="flex items-center justify-between text-accent">
										<span className="grid size-8 place-items-center font-mono text-3xl leading-none">
											{platform.id === "linux" ? (
												<LinuxGlyph className="size-7 fill-current" />
											) : (
												platform.glyph
											)}
										</span>
										<Download className="size-5" />
									</span>
									<span className="mt-4 block text-lg font-bold">
										{platform.name}
									</span>
									<span className="mt-1 block text-xs font-normal text-muted">
										{platform.format}
									</span>
								</DesktopDownloadButton>
								<div className="mt-3 px-1">
									<DesktopDownloadButton
										file={platform.alternativeFile}
										className="text-xs text-muted hover:text-accent"
									>
										{platform.alternativeLabel}{" "}
										<ArrowRight className="ml-1 inline size-3" />
									</DesktopDownloadButton>
								</div>
							</div>
						))}
					</div>
				</section>
			</div>
		</MyMiniLayout>
	);
}
