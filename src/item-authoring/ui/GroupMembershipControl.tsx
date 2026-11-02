import { useMemo, useState } from "react";
import { Tags, X } from "lucide-react";
import { GroupNameSchema } from "~/item-definition/schema/GroupNameSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Button } from "~/ui/ui/Button";

/** Assigns existing project groups or explicitly creates a named membership in this draft. */
export const GroupMembershipControl = ({
	groups,
	knownGroups,
	onChangeFn,
	error,
}: {
	readonly groups: readonly string[];
	readonly knownGroups: readonly string[];
	readonly onChangeFn: (groups: string[]) => void;
	readonly error?: string;
}) => {
	const [query, setQueryFn] = useState("");
	const options = useMemo(
		() =>
			knownGroups
				.filter((group) => !groups.includes(group))
				.map((group) => ({
					id: group,
					label: group,
					terms: [
						group,
					],
				})),
		[
			groups,
			knownGroups,
		],
	);
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: options.map((option) => ({
					terms: option.terms,
					value: option.id,
				})),
			}),
		[
			options,
		],
	);
	const parsedName = GroupNameSchema.safeParse(query);
	const newGroup =
		parsedName.success && !knownGroups.includes(parsedName.data) ? parsedName.data : undefined;
	return (
		<div
			className="grid gap-3"
			data-ui="ItemGroupMembershipControl"
		>
			<StudioSearchCombobox
				key={JSON.stringify(groups)}
				label="Groups"
				description="Membership applies to every instance of this Item. Group names are case-sensitive."
				emptyLabel="No available Groups"
				emptyIcon={Tags}
				emptyDescription="Enter a name in this field and choose Create group to add a new Group."
				error={error}
				options={options}
				searchFn={searchFn}
				value=""
				onInputChangeFn={setQueryFn}
				onChangeFn={(group) => {
					if (group !== "" && !groups.includes(group))
						onChangeFn([
							...groups,
							group,
						]);
					setQueryFn("");
				}}
				renderPreviewFn={() => <Tags className="size-5 shrink-0 text-accent" />}
			/>
			<p className="text-xs text-muted">
				To create a Group, enter its name above and choose Create group.
			</p>
			{newGroup === undefined ? null : (
				<Button
					data-action={`create item group ${newGroup}`}
					onClick={() => {
						onChangeFn([
							...groups,
							newGroup,
						]);
						setQueryFn("");
					}}
					className="w-fit gap-2 px-3 py-2 text-sm"
				>
					<Tags className="size-4" /> Create group “{newGroup}”
				</Button>
			)}
			<div className="flex flex-wrap gap-2">
				{groups.map((group) => (
					<span
						key={group}
						className="flex items-center gap-2 rounded-lg border border-control-border bg-surface px-3 py-2 text-sm"
					>
						<Tags className="size-4 text-accent" />
						{group}
						<LinkButton
							data-action={`remove item group ${group}`}
							title={`Remove ${group}`}
							onClick={() => onChangeFn(groups.filter((value) => value !== group))}
						>
							<X className="size-4" />
						</LinkButton>
					</span>
				))}
			</div>
		</div>
	);
};
