import serakkiLicense from "../../../EULA.md?legal";

/** Both installer surfaces give advance notice beside every native download choice. */
export function DownloadLicenseNotice() {
	return (
		<small
			data-ui="DownloadLicenseNotice"
			className="block mt-[18px] text-[12px] leading-[1.5] text-muted"
		>
			<span data-nosnippet="">
				{serakkiLicense.downloadNotice}{" "}
				<a
					href="/legal/license/"
					className="text-inherit font-semibold whitespace-nowrap underline underline-offset-[3px]"
				>
					License · {serakkiLicense.version}
				</a>
			</span>
		</small>
	);
}
