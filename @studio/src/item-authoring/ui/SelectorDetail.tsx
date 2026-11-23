import type { ReactNode } from "react";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { GroupMembers } from "~studio/item-authoring/ui/GroupMembers";
import { DetailReference } from "~studio/item-authoring/ui/DetailReference";
import { match } from "ts-pattern";
import { Tags } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";

/** Presents one authored item selector in Studio detail copy. */
export const SelectorDetail = ({
	selector,
	description,
	eyebrow,
}: {
	readonly selector: SelectorSchema.Type;
	readonly description?: ReactNode;
	readonly eyebrow?: ReactNode;
}) => {
	const project = useStudioProject();
	return match(selector)
		.with(
			{
				type: "any",
			},
			() => (
				<div
					className="grid gap-1"
					data-ui="StudioAnySelectorDetail"
				>
					{eyebrow}
					<strong>Any</strong>
					<span className="text-xs text-muted">
						{description ?? "Any present Item in the selected population."}
					</span>
				</div>
			),
		)
		.with(
			{
				type: "item",
			},
			({ itemUid }) => (
				<DetailReference
					itemUid={itemUid}
					eyebrow={eyebrow}
					description={description}
				/>
			),
		)
		.with(
			{
				type: "group",
			},
			({ groupUid }) => (
				<div
					className="grid min-w-0 gap-3"
					data-ui="StudioGroupSelectorDetail"
				>
					<div className="flex min-w-0 items-center gap-2">
						<Tags className="size-5 shrink-0 text-accent" />
						<div className="min-w-0">
							{eyebrow}
							<strong className="block break-words text-foreground">
								Group:{" "}
								{project.config.groups.find(({ uid }) => uid === groupUid)?.title ??
									"Missing Group"}
							</strong>
							{description === undefined ? null : (
								<span className="block text-xs text-muted">{description}</span>
							)}
						</div>
					</div>
					<GroupMembers
						items={[
							...project.config.itemById.values(),
						].filter((item) =>
							matchesItemSelectorFn({
								item,
								selector,
							}),
						)}
					/>
				</div>
			),
		)
		.exhaustive();
};
