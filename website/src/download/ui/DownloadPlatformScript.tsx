// The static document needs its platform hint before paint, independently of hydration.
const platformScript = `{
const platform = navigator.platform;
const choice = /Mac/.test(platform) ? "mac" : /Win/.test(platform) ? "windows" : /Linux/.test(platform) ? "linux" : undefined;
if (choice) document.documentElement.dataset.uiDownloadPlatform = choice;
}`;

export function DownloadPlatformScript() {
	return (
		<script
			dangerouslySetInnerHTML={{
				__html: platformScript,
			}}
		/>
	);
}
