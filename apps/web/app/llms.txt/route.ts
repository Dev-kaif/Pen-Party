import { questions } from "@/Component/landing/questions";
import {
  DEMO,
  FEATURES,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_URL,
  SOURCE_URL,
} from "@/lib/site";

const text = `# ${SITE_NAME}

> ${SITE_DESCRIPTION}

${SITE_NAME} is a web app. People create a room, share its code or link, and draw on the same canvas. The AI only works when someone asks, with a command in the chat of the canvas. Its results are a preview that only that person sees until they keep it.

## What it does

${FEATURES.map((feature) => `- ${feature}`).join("\n")}

## AI commands

- /draw: turns a description into shapes
- /improve: changes the selected shapes, and leaves the rest as it was
- /solve: solves the selected problem, and puts the answer next to it

## Questions

${questions.map(({ question, answer }) => `### ${question}\n\n${answer}`).join("\n\n")}

## Links

- [Home page](${SITE_URL}): what it looks like and how it works
- [Demo video](${DEMO.url}): ${DEMO.description}
- [Sign up or log in](${SITE_URL}/auth): needed to open a canvas
- [Source code](${SOURCE_URL}): how to run it yourself
- [Canvas guide](${SOURCE_URL}/blob/main/docs/canvas.md): every tool in detail
`;

export const dynamic = "force-static";

/** The site in plain text, for AI assistants. See llmstxt.org. */
export const GET = () =>
  new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
