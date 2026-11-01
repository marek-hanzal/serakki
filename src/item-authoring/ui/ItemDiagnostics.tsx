import { useMemo } from "react";
import { match } from "ts-pattern";
import { ClipboardCheck, Download } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readItemDiagnosticsFn } from "~/game-config-diagnostic/fn/readItemDiagnosticsFn";
import { formatItemDiagnosticsTextFn } from "~/game-config-diagnostic/fn/formatItemDiagnosticsTextFn";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { LinkButtonClassName } from "~/ui/constant/LinkButtonClassName";
import { CursorClassName } from "~/ui/constant/CursorClassName";
import { Status } from "~/ui/ui/Status";

/** A projection of accepted configuration only; Board counters and unsaved drafts are not inputs. */
export const ItemDiagnostics = ({ itemUid }: { readonly itemUid: string }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const report = useMemo(
		() =>
			readItemDiagnosticsFn({
				config: project.config,
				projectId: project.projectId,
				revision: project.revision,
				itemUid,
			}),
		[
			project.config,
			project.projectId,
			project.revision,
			itemUid,
		],
	);
	const exportUrl = useMemo(
		() =>
			report === undefined
				? undefined
				: `data:text/plain;charset=utf-8,${encodeURIComponent(formatItemDiagnosticsTextFn(report).toWellFormed())}`,
		[
			report,
		],
	);
	if (report === undefined) return null;
	return (
		<div
			data-ui="StudioItemDiagnostics"
			className="grid min-w-0 gap-4"
		>
			<div className="flex items-center justify-between gap-4 text-sm text-muted">
				<p>
					Accepted revision {report.revision} · {report.findings.length}{" "}
					{report.findings.length === 1 ? "advisory" : "advisories"}. Autosave may still
					be pending.
				</p>
				<a
					data-action="export item diagnostics"
					className={`${LinkButtonClassName} ${CursorClassName.pointer} inline-flex shrink-0 items-center gap-2`}
					href={exportUrl}
					download={`item-${encodeURIComponent(itemUid)}.diagnostics.r${report.revision}.txt`}
				>
					<Download className="size-4" /> Export text
				</a>
			</div>
			{report.findings.length === 0 ? (
				<Status
					icon={ClipboardCheck}
					title="No supported pitfalls found"
					description="These checks found no advisories. This is not proof of safe or complete gameplay."
				/>
			) : (
				report.findings.map((finding) => (
					<StudioRootCard
						key={finding.id}
						dataUi="StudioItemDiagnostic"
					>
						<div className="grid min-w-0 gap-3">
							<div>
								<p className="text-xs text-muted">Advisory · {finding.code}</p>
								<h3 className="text-base font-semibold text-foreground">
									{finding.title}
								</h3>
							</div>
							<p className="text-sm text-foreground">{finding.detail}</p>
							<p className="text-sm text-foreground">{finding.recommendation}</p>
							<details className="min-w-0 border-t border-line pt-3 text-sm">
								<summary className={`${CursorClassName.pointer} text-muted`}>
									Evidence and {finding.sources.length} source locations
								</summary>
								<div className="grid min-w-0 gap-2 pt-3">
									<p className="text-sm text-muted">{finding.evidence}</p>
									{finding.sources.map((source) => (
										<div
											key={`${source.path}/${source.label}`}
											className="grid min-w-0 gap-0.5"
										>
											<LinkButtonLink
												data-action={`open diagnostic source ${source.itemUid} ${source.section}`}
												from={studioEntry}
												to="./items/$itemUid/detail/$sectionId"
												params={{
													projectId: project.projectId,
													itemUid: source.itemUid,
													sectionId: source.section,
												}}
												search={{
													ruleSetUid: undefined,
													conditionUid: undefined,
													counterUid: undefined,
													influenceUid: undefined,
													...match(source)
														.with(
															{
																section: "rulesets",
															},
															({ definitionUid }) => ({
																ruleSetUid: definitionUid,
															}),
														)
														.with(
															{
																section: "conditions",
															},
															({ definitionUid }) => ({
																conditionUid: definitionUid,
															}),
														)
														.with(
															{
																section: "counters",
															},
															({ definitionUid }) => ({
																counterUid: definitionUid,
															}),
														)
														.with(
															{
																section: "influences",
															},
															({ definitionUid }) => ({
																influenceUid: definitionUid,
															}),
														)
														.otherwise(() => ({})),
												}}
												className="justify-self-start text-left"
											>
												{source.label}
											</LinkButtonLink>
											<code className="break-all text-xs text-muted">
												{source.path}
											</code>
										</div>
									))}
								</div>
							</details>
						</div>
					</StudioRootCard>
				))
			)}
			<details className="text-sm text-muted">
				<summary className={CursorClassName.pointer}>Coverage and limits</summary>
				<div className="grid gap-2 pt-3">
					<p className="break-all">Configuration snapshot: {report.snapshotId}</p>
					{report.coverage.map((entry) => (
						<p key={entry}>{entry}</p>
					))}
				</div>
			</details>
		</div>
	);
};
