import type { Metadata } from "next";

/** Where the app lives. Only another copy of it has to set the variable. */
export const SITE_URL = new URL(
  process.env.NEXT_PUBLIC_SITE_URL || "https://penparty.app",
).origin;
export const SITE_NAME = "Pen Party";
export const SOURCE_URL = "https://github.com/Dev-kaif/Pen-Party";
export const SITE_TITLE =
  "Pen Party | A shared whiteboard with AI that draws and solves";
export const SITE_DESCRIPTION =
  "Draw together live on one canvas. Ask the AI to turn words into editable diagrams, clean up a rough sketch, or solve a problem right where you wrote it.";

export const FEATURES = [
  "Live drawing with cursors, chat and rooms for each group",
  "AI that turns a description into flowcharts, mind maps and drawings made of editable shapes",
  "AI that cleans up rough sketches and adds labels",
  "AI that solves handwritten or typed problems on the canvas and shows the steps in the chat",
  "Separate invite codes for editing and for viewing",
  "Graph plotting from equations",
  "Import of images, text and SVG, and export as PNG or SVG",
];

/** Pages with their own words lose the picture of the site without this. */
const image = {
  url: "/opengraph-image.png",
  width: 1200,
  height: 630,
  alt: "Pen Party: a sketch of 3 × 240 + 90 on a whiteboard, solved in place, with the cursors of two people",
};

/** What a link looks like in a chat or a post. Pages can change the words. */
export const sharedAs = (title: string, description: string) =>
  ({
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_US",
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  }) satisfies Metadata;

const DEMO_ID = "7gk5XheAn1w";
/** The film of the app on YouTube. */
export const DEMO = {
  url: `https://youtu.be/${DEMO_ID}`,
  player: `https://www.youtube.com/embed/${DEMO_ID}`,
  thumbnail: `https://i.ytimg.com/vi/${DEMO_ID}/hqdefault.jpg`,
  title: "Pen Party: Draw, Plan and Chat Together on One Live Canvas",
  description:
    "Four friends plan a music night on a live canvas: drawing together, inviting people with a code, asking the AI, plotting math designs and chatting.",
  seconds: 118,
  published: "2026-12-31T22:03:06-08:00",
};
