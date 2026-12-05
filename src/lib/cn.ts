import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge must know that the Geist typography utilities
 * (text-heading-24, text-label-13, text-copy-14, text-button-12 …) are
 * font-size utilities. Otherwise it treats them as text *colors* and drops
 * e.g. `text-bg-100` when combined with `text-button-14`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [(v: string) => /^(heading|label|copy|button)-\d+$/.test(v)] }],
      // Geist elevation tokens defined in globals.css (@theme --shadow-*)
      shadow: [{ shadow: ["border", "small", "menu", "modal", "focus"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
