import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { BookOpen, TriangleAlert } from "lucide-react";
import type { ComponentProps } from "react";
import { useMemo } from "react";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import type { readMarkdownResourceFn } from "~/game-config-resource/fn/readMarkdownResourceFn";
import { readMarkdownResourcesFn } from "~studio/game-config-resource/fn/readMarkdownResourcesFn";
import { ResourceMarkdown } from "~/resource-delivery/ui/ResourceMarkdown";
import { MarkdownResourceImage } from "~/resource-delivery/ui/MarkdownResourceImage";
import { Status } from "~/primitive/ui/Status";

const IntroductionImage = ({
	reference,
	available,
	alt,
	title,
}: {
	readonly reference: readMarkdownResourceFn.Reference;
	readonly available: boolean;
} & Pick<ComponentProps<"img">, "alt" | "title">) => {
	const src = useResourceUrl(available ? reference.resourceUid : undefined, "pack");
	return (
		<MarkdownResourceImage
			reference={reference}
			src={src}
			alt={alt}
			title={title}
		/>
	);
};

export const ProjectIntroductionDetail = ({
	project,
}: {
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const introduction = project.config.meta.introduction ?? "";
	const references = useMemo(
		() => readMarkdownResourcesFn(introduction),
		[
			introduction,
		],
	);
	const availableFn = (reference: readMarkdownResourceFn.Reference) =>
		project.resources.some(
			({ uid, type }) => uid === reference.resourceUid && type === reference.resourceType,
		);
	const missing = references.filter((reference) => !availableFn(reference));
	return (
		<StudioRootCard dataUi="ProjectIntroductionDetail">
			{introduction.trim() ? (
				<>
					{missing.length === 0 ? null : (
						<div
							className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-warning"
							data-ui="IntroductionMissingResources"
						>
							<p className="flex items-center gap-2 font-semibold">
								<TriangleAlert className="size-4" />
								Missing letter images
							</p>
							<ul className="mt-2 grid gap-1">
								{missing.map(({ resourceType, resourceUid }) => (
									<li
										key={JSON.stringify([
											resourceType,
											resourceUid,
										])}
									>
										<code>
											{resourceType}:{resourceUid}
										</code>
									</li>
								))}
							</ul>
						</div>
					)}
					<ResourceMarkdown
						renderResourceFn={(reference, props) => (
							<IntroductionImage
								reference={reference}
								available={availableFn(reference)}
								{...props}
							/>
						)}
					>
						{introduction}
					</ResourceMarkdown>
				</>
			) : (
				<Status
					dataUi="ProjectIntroductionEmpty"
					icon={BookOpen}
					size="large"
					variant="flat"
					title="No introduction yet"
					description="Players will enter the game without an introduction."
				/>
			)}
		</StudioRootCard>
	);
};
