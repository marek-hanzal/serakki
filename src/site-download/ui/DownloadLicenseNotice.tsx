import { homeProductFacts } from "~/site-home/config/homeProductFacts";

/** Both installer surfaces give advance notice beside every native download choice. */
export function DownloadLicenseNotice() {
	return (
		<small
			data-ui="DownloadLicenseNotice"
			className="block mt-[18px] text-[12px] leading-[1.5] text-muted"
		>
			<span data-nosnippet="">
				{homeProductFacts.miniDownloadNotice}{" "}
				<a
					href="/legal/license/"
					className="text-inherit font-semibold whitespace-nowrap underline underline-offset-[3px]"
				>
					License
				</a>
			</span>
		</small>
	);
}
