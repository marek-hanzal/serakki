import { UserRound } from "lucide-react";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorOverviewCard } from "~/authoring-shell/ui/EditorOverviewCard";

/** Profile renders only the verified identity admitted for this document. */
export const MyProfile = ({ user }: { readonly user: AuthenticatedUserSchema.Type }) => (
	<EditorSectionPage
		contentClassName="data-[ui-content-mode=scroll]:pb-3"
		header={
			<EditorSectionNavigation title={<h1 className="text-base font-semibold">Profile</h1>} />
		}
	>
		<div
			className="my-page-content"
			data-ui="MyProfile"
		>
			<div className="my-page-introduction">
				<div className="my-page-symbol">
					<UserRound className="size-7" />
				</div>
				<div>
					<h2>Your place in Serakki</h2>
					<p>Your account, games and discoveries.</p>
				</div>
			</div>
			<EditorOverviewCard
				title="Account"
				action={null}
				dataUi="MyAccount"
				body={
					<dl className="my-account-fields">
						<div>
							<dt>Email</dt>
							<dd>{user.email}</dd>
						</div>
						<div>
							<dt>Player ID</dt>
							<dd className="font-mono text-xs">{user.id}</dd>
						</div>
					</dl>
				}
			/>
		</div>
	</EditorSectionPage>
);
