import serakkiLicense from "../../../../../EULA.md?legal";
import "../style/download-license-notice.css";

/** Both installer surfaces give advance notice beside every native download choice. */
export function DownloadLicenseNotice() {
	return (
		<small
			data-ui="DownloadLicenseNotice"
			className="download-license-notice"
		>
			<span data-nosnippet="">
				{serakkiLicense.downloadNotice}{" "}
				<a href="/license/">License · {serakkiLicense.version}</a>
			</span>
		</small>
	);
}
