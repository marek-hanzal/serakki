import type { ReactNode } from "react";
import { FactList } from "~studio/ui/ui/FactList";

export const DetailFacts = ({
	children,
	columns,
}: {
	readonly children: ReactNode;
	readonly columns?: 2 | 3;
}) => <FactList columns={columns}>{children}</FactList>;
