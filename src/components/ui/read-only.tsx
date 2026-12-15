"use client";

import { createContext, useContext } from "react";

/**
 * True inside a board the signed-in person can only view (viewers, view-only
 * guests, archived boards). Editable text and cells read it and stop editing.
 */
export const ReadOnlyContext = createContext(false);

export const useReadOnly = () => useContext(ReadOnlyContext);
