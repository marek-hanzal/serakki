import { Markdown } from "~/ui/ui/Markdown";
import type { ReactNode } from "react";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { projectAuthoredOutcomeFn } from "~/outcome/fn/projectAuthoredOutcomeFn";
import { Outcomes } from "~/outcome/ui/Outcomes";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { DetailReference } from "~/item-authoring/ui/DetailReference";
import { RulesDetail } from "~/item-authoring/ui/RulesDetail";

import { StudioInfoTooltip } from "~/studio-control/ui/StudioInfoTooltip";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

import { TemplateDetailReference } from "~/template-authoring/ui/TemplateDetailReference";

/** Renders canonical authored outcome through the shared outcome presentation. */
export const OutcomeDetail = ({
	emptyLabel,
	outcome,
	title,
	description,
}: {
	readonly emptyLabel?: string;
	readonly outcome?: OutcomeTableSchema.Type;
	readonly title?: ReactNode;
	readonly description?: ReactNode;
}) => {
	const project = useStudioProject();

	const items = project.config.itemById;
	return (
		<section
			className="min-w-0"
			data-ui="StudioOutcomeDetail"
		>
			<h4 className="flex items-center gap-1 pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
				{title ?? "Outcomes"}
				<StudioInfoTooltip
					content={
						description ?? (
							<Markdown>
								What this action can create or change. Amounts, chances and
								conditions determine the final result.
							</Markdown>
						)
					}
				/>
			</h4>
			{outcome?.length === 1 ? <div className="mb-3 border-t border-line" /> : null}
			<Outcomes
				emptyLabel={emptyLabel ?? "No outcome configured."}
				outcome={projectAuthoredOutcomeFn(
					outcome,
					items,
					project.config.templates,
					project.config.music?.playlists,
				)}
				renderItemDetailFn={(item) =>
					item.rules.length === 0 ? null : (
						<div className="ml-24">
							<RulesDetail rules={item.rules} />
						</div>
					)
				}
				renderItemFn={(item, eyebrow) => (
					<DetailReference
						eyebrow={eyebrow}
						itemUid={item.itemUid}
						description={item.placement === "random" ? "Random" : "Drop"}
					/>
				)}
				renderSetDetailFn={(set) =>
					set.rules === undefined || set.rules.length === 0 ? null : (
						<div className="mb-3 grid gap-3">
							<StudioFormSectionDivider
								title="Rules"
								variant="secondary"
							/>
							<RulesDetail rules={set.rules} />
							<StudioFormSectionDivider
								title="Items"
								variant="secondary"
							/>
						</div>
					)
				}
				renderTemplateReferenceFn={(templateUid, label) => (
					<TemplateDetailReference templateUid={templateUid}>
						{label}
					</TemplateDetailReference>
				)}
				variant="studio-tree"
			/>
		</section>
	);
};
