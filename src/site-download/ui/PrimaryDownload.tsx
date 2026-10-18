import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArrowDown } from "lucide-react";
import { miniDownloadPlatforms } from "~/site-download/config/miniDownloadPlatforms";
import { DownloadLicenseNotice } from "~/site-download/ui/DownloadLicenseNotice";
import "~/site-download/style/primary-download.css";

/** The document's pre-paint platform hint selects native links without hydration. */
export function PrimaryDownload() {
	return (
		<div data-ui="PrimaryDownload">
			{miniDownloadPlatforms.map((platform) => (
				<div
					key={platform.id}
					className="primary-download-platform hidden"
					{...readDataUiFn({
						dataUi: "PrimaryDownloadPlatform",
						state: {
							platform: platform.id,
						},
					})}
				>
					<a
						data-action={`download serakki mini for ${platform.name.toLowerCase()}`}
						className="inline-flex items-center justify-between gap-[40px] min-w-[450px] py-[18px] px-[28px] bg-accent text-ink font-display text-[27px] font-[750] rounded-[18px_18px_35px_18px] shadow-[0_7px_0_var(--color-accent-paper),0_18px_30px_-20px_color-mix(in_srgb,var(--color-media)_66.667%,transparent)] transition-[background,box-shadow] duration-[180ms] hover:text-ink hover:shadow-[0_7px_0_var(--color-accent-paper),0_0_40px_-10px_color-mix(in_srgb,var(--color-accent)_50.196%,transparent)] no-underline"
						href={platform.href}
					>
						<span className="">
							Download Serakki Mini
							<small className="block mt-[4px] text-[13px] font-medium leading-[1.2]">
								for {platform.name}
								{platform.id === "mac" && " · Apple Silicon"}
							</small>
						</span>
						<ArrowDown className="w-[32px] h-[32px] shrink-0" />
					</a>
					<div className="flex gap-[22px] mt-[20px]">
						{miniDownloadPlatforms
							.filter((other) => other.id !== platform.id)
							.map((other) => (
								<a
									data-action={`download serakki mini for ${other.name.toLowerCase()}`}
									key={other.id}
									className="text-[13px] text-muted underline underline-offset-[4px] decoration-border-dark hover:text-accent"
									href={other.href}
								>
									for {other.name}
									{other.id === "mac" && " · Apple Silicon"}
								</a>
							))}
					</div>
				</div>
			))}
			<DownloadLicenseNotice />
		</div>
	);
}
