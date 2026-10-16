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
			className="grid max-w-208 gap-8 px-4 py-5"
			data-ui="MyProfile"
		>
			<div className="flex items-center gap-4">
				<div className="grid size-14 shrink-0 place-items-center rounded-3xl border border-accent/30 bg-accent/8 text-accent">
					<UserRound className="size-7" />
				</div>
				<div>
					<h2 className="text-[1.375rem] font-semibold">Your place in Serakki</h2>
					<p className="mt-[0.35rem] text-sm leading-[1.5] text-muted">
						Your account, games and discoveries.
					</p>
				</div>
			</div>
			<EditorOverviewCard
				title="Account"
				action={null}
				dataUi="MyAccount"
				body={
					<dl className="grid gap-5 py-3">
						<div className="grid grid-cols-[8rem_minmax(0,1fr)] items-baseline gap-4">
							<dt className="text-[0.8125rem] text-muted">Email</dt>
							<dd className="wrap-anywhere">{user.email}</dd>
						</div>
						<div className="grid grid-cols-[8rem_minmax(0,1fr)] items-baseline gap-4">
							<dt className="text-[0.8125rem] text-muted">Player ID</dt>
							<dd className="wrap-anywhere font-mono text-xs leading-[1.5]">
								{user.id}
							</dd>
						</div>
					</dl>
				}
			/>
		</div>
	</EditorSectionPage>
);
