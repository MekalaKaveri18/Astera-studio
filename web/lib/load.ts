import { DataError } from "./data";

export type Loaded<T> = { data: T; error: null } | { data: null; error: string };

/** Runs a loader. A DataError becomes a message the page shows; any other error is a real bug and is rethrown. */
export function attempt<T>(load: () => T): Loaded<T> {
  try {
    return { data: load(), error: null };
  } catch (e) {
    if (e instanceof DataError) return { data: null, error: e.message };
    throw e;
  }
}
