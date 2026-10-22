import { ArrowRight, Download, MonitorCheck } from "lucide-react";
import { ArtworkCardContent } from "~/ui/ui/ArtworkCardContent";
import { artworkCardClassName } from "~/ui/constant/artworkCardClassName";
import { readDesktopDownloadPlatformsFn } from "../fn/readDesktopDownloadPlatformsFn";
import { DesktopDownloadButton } from "./DesktopDownloadButton";
import { PurchaseContractGate } from "~/purchase-contract/ui/PurchaseContractGate";

/** Keep this baseline aligned with pinned Electron; Ubuntu testing does not certify other distros. */
function SystemRequirements() {
	return (
		<section
			className="mt-8 rounded-xl border border-line bg-surface-raised/35 p-6"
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
					<dt className="font-semibold">Linux</dt>
					<dd className="mt-1 text-muted">Ubuntu is tested.</dd>
					<dd className="mt-2 text-muted">
						Use a release supported by both Chromium and the distribution vendor. Other
						distributions haven’t been tested.
					</dd>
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
	return edition === "mini" ? (
		<DownloadOptions edition={edition} />
	) : (
		<PurchaseContractGate purpose="download">
			<DownloadOptions edition={edition} />
		</PurchaseContractGate>
	);
}

function DownloadOptions({ edition }: { readonly edition: "mini" | "serakki" }) {
	return (
		<div data-ui="DesktopDownloads">
			<div className="grid grid-cols-3 gap-5">
				{readDesktopDownloadPlatformsFn(edition).map((platform) => (
					<div
						key={platform.id}
						className="min-w-0"
					>
						<DesktopDownloadButton
							file={platform.file}
							variant="card"
							className={`${artworkCardClassName} h-32 w-full grid-cols-1 grid-rows-[minmax(0,1fr)_auto] items-stretch justify-stretch border-0 border-l-2 p-0 font-normal shadow-none hover:border-accent disabled:hover:border-line-strong`}
						>
							<ArtworkCardContent
								artworkClassName="pointer-events-none min-h-0 p-2"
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
						{"alternativeFile" in platform && (
							<div className="mt-3 px-1">
								<DesktopDownloadButton
									file={platform.alternativeFile}
									className="text-xs text-muted hover:text-accent"
								>
									{platform.alternativeLabel}{" "}
									<ArrowRight className="ml-1 inline size-3" />
								</DesktopDownloadButton>
							</div>
						)}
					</div>
				))}
			</div>
			<SystemRequirements />
		</div>
	);
}
