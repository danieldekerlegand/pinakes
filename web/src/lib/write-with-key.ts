let key = "";

/** The reviewer's key, kept in this tab's memory only: never in storage, and gone when the page is. */
export const heldKey = () => key;
export const setKey = (given: string) => { key = given.trim(); };

/** A decision that the service may ask a key for. What went wrong is told in a reader's words. */
export async function write(url: string, method: string, body: object): Promise<void> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json", ...(key && { "X-API-Key": key }) }, body: JSON.stringify(body) }).catch(() => null);
  if (res?.ok) return;
  if (res?.status === 401) throw new Error("This atlas asks reviewers for a key. Enter yours at the top of the page.");
  if (res?.status === 403) throw new Error("That key is not one this atlas knows.");
  if (res?.status === 429) throw new Error("That is a lot at once. Try again in a minute.");
  throw new Error((await res?.json().catch(() => null))?.message ?? "That could not be saved. Try again.");
}
