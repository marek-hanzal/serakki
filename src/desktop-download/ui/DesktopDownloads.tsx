import { Download, MonitorCheck } from "lucide-react";
import { ArtworkCardContent } from "~/ui/ui/ArtworkCardContent";
import { artworkCardClassName } from "~/ui/constant/artworkCardClassName";
import { readDesktopDownloadPlatformsFn } from "../fn/readDesktopDownloadPlatformsFn";
import { DesktopDownloadButton } from "./DesktopDownloadButton";

/** Native requirements follow pinned Electron; Linux uses the Windows build through Proton. */
function SystemRequirements() {
	return (
		<section
			className="mt-10"
			data-ui="DesktopSystemRequirements"
		>
			<h2 className="flex items-center gap-3 text-xl font-semibold">
				<MonitorCheck
					className="size-6 text-accent"
					strokeWidth={1.5}
				/>
				System requirements
			</h2>
			<dl className="mt-5 grid grid-cols-3 gap-8 text-sm leading-relaxed">
				<div>
					<dt className="font-semibold">Windows</dt>
					<dd className="mt-1 text-muted">Windows 10 or newer · x64</dd>
				</div>
				<div>
					<dt className="font-semibold">Mac</dt>
					<dd className="mt-1 text-muted">macOS 13 Ventura or newer · Apple Silicon</dd>
				</div>
				<div>
					<dt className="font-semibold">Linux · Proton</dt>
					<dd className="mt-1 text-muted">Run the Windows build through Proton.</dd>
					<dd className="mt-2 text-muted">Native Linux builds are not provided.</dd>
				</div>
			</dl>
			<div className="mt-5 border-t border-line pt-5 text-sm leading-relaxed">
				<h3 className="font-semibold">Graphics</h3>
				<p className="mt-1 text-muted">
					WebGL or WebGPU support, with hardware acceleration enabled and up-to-date
					graphics drivers.
				</p>
				<p className="mt-3 text-subtle">
					Larger Serapacks and Studio projects can be more demanding.
				</p>
			</div>
		</section>
	);
}

/** Edition pages share installer presentation; every click retains fresh account-bound issuance. */
export function DesktopDownloads({ edition }: { readonly edition: "mini" | "serakki" }) {
	return (
		<div data-ui="DesktopDownloads">
			<div className="grid grid-cols-2 gap-5">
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
					</div>
				))}
			</div>
			<SystemRequirements />
		</div>
	);
}
