import type { z } from "zod";
import { Fragment, type ReactNode } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { readRuleSentenceFn } from "~studio/rule/ui/readRuleSentenceFn";

interface Props {
	readonly condition: z.infer<typeof ConditionSchema>;
	readonly wrap?: boolean;
}

const negateFn = (content: ReactNode, not: boolean): ReactNode =>
	not ? (
		<>
			<strong className="font-semibold text-accent">NOT</strong> ({content})
		</>
	) : (
		content
	);

const conditionBodyFn = (
	node: ConditionSchema.Node,
	config: GameConfig,
	nested = false,
): ReactNode => {
	if (node.type !== "group") return readRuleSentenceFn(node, config);
	if (node.children.length === 0) return undefined;
	const body = node.children.map((child, index) => (
		<Fragment key={child.type === "group" ? child.uid : index}>
			{index === 0 ? null : (
				<span className="font-medium text-foreground"> {node.operator} </span>
			)}
			{conditionBodyFn(child, config, true)}
		</Fragment>
	));
	return negateFn(nested && !node.not ? <>({body})</> : body, node.not === true);
};

/** Prose describes the editable draft; Save owns validation feedback. */
export const RuleSummary = ({ condition, wrap }: Props) => {
	const { config } = useStudioProject();
	const body = conditionBodyFn(condition.root, config);
	const sentence =
		body === undefined ? (
			"—"
		) : (
			<>
				<span className="font-medium text-foreground">Passes when </span>
				{body}.
			</>
		);
	return (
		<p
			className="min-w-0 text-sm leading-6 text-muted data-[ui-wrap=false]:truncate"
			{...readDataUiFn({
				dataUi: "RuleSummary",
				state: {
					wrap: wrap ?? false,
				},
			})}
		>
			{sentence}
		</p>
	);
};
