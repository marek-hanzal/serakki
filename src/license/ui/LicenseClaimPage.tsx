import { getRouteApi } from "@tanstack/react-router";
import { PrimaryButton } from "~/ui/ui/Button";
import { LicenseClaimNotice } from "./LicenseClaimNotice";
import { useLicenseClaimController } from "./useLicenseClaimController";

export function LicenseClaimPage() {
	const { license } = getRouteApi("/my/claim/$license").useParams();
	useLicenseClaimController({
		license,
	});
	return (
		<LicenseClaimNotice
			license={license}
			title="Making it yours."
			action={
				<PrimaryButton
					disabled
					cursorIntent="wait"
				>
					Adding to your account…
				</PrimaryButton>
			}
		>
			<p>Checking your library and adding this licence if you don’t already have it.</p>
		</LicenseClaimNotice>
	);
}
