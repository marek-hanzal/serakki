import { ArrowLeft } from "lucide-react";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { FailureScreen } from "~/ui/ui/FailureScreen";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

/** A missing extra Feature never sends a base owner through Claim or mounts protected descendants. */
export function MyProductAccessFailure({ error }: { readonly error: unknown }) {
	if (!(error instanceof EntitlementError) || error.reason !== "forbidden") throw error;
	const navigation = useMyVisitNavigation();
	return (
		<FailureScreen
			dataUi="MyProductAccessFailure"
			title="This content isn’t included."
			description="Your account doesn’t have access to this part of Serakki."
			action={
				<LinkButtonLink
					data-action="return to hub"
					to="/my/hub"
					preload={false}
					disabled={navigation.blocked}
					onClick={(event) => {
						if (!navigation.readAdmittedFn()) event.preventDefault();
					}}
				>
					<ArrowLeft className="size-4" /> Back to Hub
				</LinkButtonLink>
			}
		/>
	);
}
