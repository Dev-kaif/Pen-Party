export const NAME_MAX_LENGTH = 50;

/** Control characters, halves of an emoji, and marks that reorder text. */
const UNSAFE = /[\p{Cc}\p{Surrogate}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
/** Something that reads as a web address. Initials such as J.R. are fine. */
const LINK =
  /:\/\/|\bwww\.|[a-z0-9-]\.(com|net|org|io|co|app|dev|info|biz|xyz|top|site|online|shop|link|click|me|ru|cn)\b/i;

/** What is wrong with a name that other people in a room will see, if anything. */
export function nameProblem(name: string) {
  if (!name.trim() || name.trim().length > NAME_MAX_LENGTH)
    return `Enter a name of up to ${NAME_MAX_LENGTH} characters`;
  if (UNSAFE.test(name)) return "Your name has characters that cannot be used";
  if (LINK.test(name)) return "Your name cannot contain a web address";
  return null;
}

/** A name from Google, which nobody can correct while logging in. */
export function nameFromProfile(name: unknown) {
  const cleaned = Array.from(typeof name === "string" ? name : "")
    .filter((char) => !UNSAFE.test(char))
    .join("")
    .trim();
  let short = "";
  for (const char of cleaned)
    if (short.length + char.length <= NAME_MAX_LENGTH) short += char;
    else break;
  return nameProblem(short) ? "New member" : short.trim();
}
