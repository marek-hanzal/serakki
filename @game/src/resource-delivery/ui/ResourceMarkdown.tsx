import type { ComponentProps, ReactNode } from "react";
import { defaultUrlTransform } from "react-markdown";
import { readMarkdownResourceFn } from "~/game-config-resource/fn/readMarkdownResourceFn";
import { Markdown } from "~/primitive/ui/Markdown";

export namespace ResourceMarkdown {
	export interface Props {
		readonly children: string;
		readonly className?: string;
		readonly renderResourceFn: (
			reference: readMarkdownResourceFn.Reference,
			props: Pick<ComponentProps<"img">, "alt" | "title">,
		) => ReactNode;
	}
}

/** Only image sources admit project protocols; ordinary links keep the Markdown URL policy. */
export const ResourceMarkdown = ({
	children,
	className,
	renderResourceFn,
}: ResourceMarkdown.Props) => (
	<Markdown
		className={className}
		urlTransform={(url, key) =>
			key === "src" && readMarkdownResourceFn(url) !== undefined
				? url
				: defaultUrlTransform(url)
		}
		components={{
			img: ({ src, alt, title }) => {
				const reference = typeof src === "string" ? readMarkdownResourceFn(src) : undefined;
				return reference === undefined ? (
					<img
						src={src}
						alt={alt}
						title={title}
						className="max-h-96 max-w-full object-contain"
						draggable={false}
					/>
				) : (
					renderResourceFn(reference, {
						alt,
						title,
					})
				);
			},
		}}
	>
		{children}
	</Markdown>
);
