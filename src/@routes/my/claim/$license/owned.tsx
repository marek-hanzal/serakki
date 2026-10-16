import { createFileRoute } from "@tanstack/react-router";
import { PrimaryButtonLink } from "~/ui/ui/Button";
import { LicenseClaimNotice } from "~/license/ui/LicenseClaimNotice";

export const Route = createFileRoute("/my/claim/$license/owned")({
	head: () => ({
		meta: [
			{
				title: "Already yours. All good. — Serakki",
			},
		],
	}),
	component: Notice,
});
function Notice() {
	const { license } = Route.useParams();
	return (
		<LicenseClaimNotice
			license={license}
			title="Already yours. All good."
			action={
				<PrimaryButtonLink to="/my/dashboard/catalog">Open the catalog</PrimaryButtonLink>
			}
		>
			<p>
				This licence is already assigned to your account. Its availability dates have not
				been changed.
			</p>
		</LicenseClaimNotice>
	);
}
