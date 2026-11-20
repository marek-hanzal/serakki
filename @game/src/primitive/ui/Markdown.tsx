import { Scrollable } from "~/primitive/ui/Scrollable";
import type { ComponentProps } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { twMerge } from "tailwind-merge";

export namespace Markdown {
	export interface Props extends Omit<ComponentProps<typeof ReactMarkdown>, "children"> {
		readonly children: string;
		readonly className?: string;
	}
}

/** Renders Markdown without admitting embedded HTML. */
export const Markdown = ({
	children,
	className,
	components,
	remarkPlugins,
	...props
}: Markdown.Props) => (
	<div
		className={twMerge(
			"grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 text-sm leading-6 text-muted",
			className,
		)}
		data-ui="Markdown"
	>
		<ReactMarkdown
			{...props}
			remarkPlugins={[
				remarkGfm,
				...(remarkPlugins ?? []),
			]}
			skipHtml
			components={{
				h1: ({ children: heading }) => (
					<h1 className="text-xl font-semibold text-foreground">{heading}</h1>
				),
				h2: ({ children: heading }) => (
					<h2 className="text-lg font-semibold text-foreground">{heading}</h2>
				),
				h3: ({ children: heading }) => (
					<h3 className="font-semibold text-foreground">{heading}</h3>
				),
				p: ({ children: paragraph }) => <p>{paragraph}</p>,
				strong: ({ children: strong }) => (
					<strong className="font-semibold text-foreground">{strong}</strong>
				),
				em: ({ children: emphasis }) => <em>{emphasis}</em>,
				ul: ({ children: list }) => <ul className="grid list-disc gap-2 pl-5">{list}</ul>,
				ol: ({ children: list }) => (
					<ol className="grid list-decimal gap-2 pl-5">{list}</ol>
				),
				li: ({ children: item }) => <li>{item}</li>,
				blockquote: ({ children: quote }) => (
					<blockquote className="border-l-2 border-line-strong pl-3">{quote}</blockquote>
				),
				table: ({ children: rows }) => (
					<Scrollable
						axis="horizontal"
						className="min-w-0 max-w-full rounded-md border border-line"
					>
						<table className="w-max min-w-full border-collapse text-left">{rows}</table>
					</Scrollable>
				),
				th: ({ children: heading }) => (
					<th className="border-b border-line px-3 py-2 font-semibold text-foreground whitespace-nowrap">
						{heading}
					</th>
				),
				td: ({ children: value }) => (
					<td className="border-b border-line px-3 py-2 align-top whitespace-nowrap">
						{value}
					</td>
				),
				hr: () => <hr className="border-line" />,
				a: ({ children: link, href }) => (
					<a
						className="text-accent no-underline underline-offset-2 hover:underline"
						href={href}
						rel="noopener noreferrer"
						target="_blank"
					>
						{link}
					</a>
				),
				code: ({ children: code }) => (
					<code className="rounded bg-surface px-1 py-0.5 font-mono text-foreground">
						{code}
					</code>
				),
				...components,
			}}
		>
			{children}
		</ReactMarkdown>
	</div>
);
