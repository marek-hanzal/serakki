import serakkiLicense from "../../../EULA.md?legal";
import "~/site-download/style/download-license-notice.css";

/** Both installer surfaces give advance notice beside every native download choice. */
export function DownloadLicenseNotice() {
	return (
		<small
			data-ui="DownloadLicenseNotice"
			className="download-license-notice"
		>
			<span data-nosnippet="">
				{serakkiLicense.downloadNotice}{" "}
				<a href="/legal/license/">License · {serakkiLicense.version}</a>
			</span>
		</small>
	);
}
