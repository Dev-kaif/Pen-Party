import { Patrick_Hand, Schibsted_Grotesk } from "next/font/google";

const grotesk = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-grotesk",
});
const hand = Patrick_Hand({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-hand",
});

/** Just the fonts, for pages with their own styles. */
export const fontVariables = [grotesk.variable, hand.variable];
/** Classes for a page drawn in the style of the landing page. */
export const landingTheme = `landing ${grotesk.variable} ${hand.variable}`;
