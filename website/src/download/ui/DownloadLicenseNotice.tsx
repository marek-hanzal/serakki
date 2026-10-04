import { serakkiLicense } from "../../legal/config/serakkiLicense";
import "../style/download-license-notice.css";

/** Both installer surfaces give advance notice beside every native download choice. */
export function DownloadLicenseNotice() {
	return (
		<small
			data-ui="DownloadLicenseNotice"
			className="download-license-notice"
		>
			{serakkiLicense.miniDownloadNotice}{" "}
			<a href="/license/">License · {serakkiLicense.version}</a>
		</small>
	);
}
