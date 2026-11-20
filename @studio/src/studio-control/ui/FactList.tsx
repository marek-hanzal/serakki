import type { ReactNode } from "react";

export const FactList = ({
	children,
	columns = 2,
}: {
	readonly children: ReactNode;
	readonly columns?: 1 | 2 | 3 | 4;
}) => (
	<dl
		className="grid min-w-0 grid-cols-1 gap-x-8 gap-y-3 data-[columns=2]:grid-cols-2 data-[columns=3]:grid-cols-3 data-[columns=4]:grid-cols-4"
		data-columns={columns}
	>
		{children}
	</dl>
);
