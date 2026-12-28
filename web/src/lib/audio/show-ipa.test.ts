import { expect, it } from "vitest";
import { showIpa } from "./show-ipa";

it("parts words, not sounds", () => {
  expect(showIpa("b a r b a _ ɫ a b r i i")).toBe("barba ɫabriː");
});
