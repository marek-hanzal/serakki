import { ArrowRight, Download } from "lucide-react";
import { ArtworkCardContent } from "~/ui/ui/ArtworkCardContent";
import { artworkCardClassName } from "~/ui/constant/artworkCardClassName";
import { readDesktopDownloadPlatformsFn } from "../fn/readDesktopDownloadPlatformsFn";
import { DesktopDownloadButton } from "./DesktopDownloadButton";

/** Edition pages share installer presentation; every click retains fresh account-bound issuance. */
export function DesktopDownloads({ edition }: { readonly edition: "mini" | "serakki" }) {
	return (
		<div
			className="grid grid-cols-3 gap-5"
			data-ui="DesktopDownloads"
		>
			{readDesktopDownloadPlatformsFn(edition).map((platform) => (
				<div
					key={platform.id}
					className="min-w-0"
				>
					<DesktopDownloadButton
						file={platform.file}
						variant="card"
						className={`${artworkCardClassName} h-32 w-full grid-cols-1 grid-rows-1 items-stretch justify-stretch border-0 border-l-2 p-0 font-normal shadow-none hover:border-accent disabled:hover:border-line-strong`}
					>
						<ArtworkCardContent
							artworkClassName="pointer-events-none absolute inset-0 min-h-0 p-0"
							label={platform.name}
							description={platform.format}
							artwork={
								<span className="relative isolate grid h-14 w-full place-items-center text-accent group-hover:text-accent-hover">
									<span className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/6 blur-2xl" />
									<Download
										className="size-14"
										strokeWidth={1.5}
									/>
								</span>
							}
						/>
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
	);
}
