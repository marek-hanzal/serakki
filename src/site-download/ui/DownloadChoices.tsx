import { LinuxGlyph } from "~/site-download/ui/LinuxGlyph";
import { ArrowUpRight, Download } from "lucide-react";
import "~/site-download/style/download-choices.css";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { miniDownloadPlatforms } from "~/site-download/config/miniDownloadPlatforms";
import { DownloadLicenseNotice } from "~/site-download/ui/DownloadLicenseNotice";

/** Static platform links enter the protected Hub download surface without a release API read. */
export function DownloadChoices() {
	return (
		<div
			data-ui="DownloadChoices"
			className="relative z-[1] text-ink [&_[data-ui=DownloadLicenseNotice]]:text-muted-paper"
		>
			<div
				data-ui="DownloadPlatforms"
				className="grid grid-cols-3 gap-[14px]"
			>
				{miniDownloadPlatforms.map((platform) => (
					<article
						key={platform.id}
						className="download-platform relative [--download-button-surface:var(--color-ink)]"
						{...readDataUiFn({
							dataUi: "DownloadPlatform",
							state: {
								platform: platform.id,
							},
						})}
					>
						<a
							data-action={`download serakki mini for ${platform.name.toLowerCase()}`}
							className="relative block pt-[18px] pr-[76px] pb-[18px] pl-[18px] text-paper border border-border-dark rounded-[14px_14px_24px_14px] group/download bg-(--download-button-surface) shadow-[0_5px_0_var(--color-accent-paper)] transition-[background,transform,box-shadow] duration-[180ms] ease-[ease] hover:bg-panel hover:text-paper hover:-translate-y-[2px] hover:shadow-[0_7px_0_var(--color-accent-paper)] active:translate-y-[2px] active:shadow-[0_3px_0_var(--color-accent-paper)]"
							href={platform.href}
						>
							<div className="flex items-center gap-[12px]">
								<span className="w-[28px] h-[28px] grid place-items-center flex-none font-mono text-[28px] text-accent leading-none">
									{platform.id === "linux" ? (
										<LinuxGlyph className="size-[22px] fill-current" />
									) : (
										platform.glyph
									)}
								</span>
								<h3 className="m-0 text-[24px] font-bold">{platform.name}</h3>
							</div>
							<span className="absolute right-[18px] top-[25px] grid place-items-center w-[42px] h-[42px] rounded-[50%] bg-accent text-ink transition-transform duration-[180ms] ease-[ease] group-hover/download:translate-y-[2px]">
								<Download className="size-[23px] stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]" />
							</span>
							<span className="block mt-[5px] mr-0 mb-0 ml-[40px] text-[12px] text-muted">
								Download {platform.format}
							</span>
						</a>
						<a
							data-action={`download alternative serakki mini for ${platform.name.toLowerCase()}`}
							className="inline-block text-[12px] text-accent-paper underline underline-offset-[4px] mt-[14px] mr-0 mb-0 ml-[18px]"
							href={platform.alternativeHref}
						>
							{platform.alternativeLabel}
							<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
						</a>
					</article>
				))}
			</div>
			<DownloadLicenseNotice />
		</div>
	);
}
