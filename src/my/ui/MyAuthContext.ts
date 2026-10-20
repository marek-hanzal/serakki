import { createContext } from "react";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";

export const MyAuthContext = createContext<BrowserAuth | undefined>(undefined);
