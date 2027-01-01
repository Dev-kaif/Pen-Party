import type { MetadataRoute } from "next";
import { DEMO, SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      priority: 1,
      videos: [
        {
          title: DEMO.title,
          description: DEMO.description,
          thumbnail_loc: DEMO.thumbnail,
          player_loc: DEMO.player,
          duration: DEMO.seconds,
          publication_date: DEMO.published,
        },
      ],
    },
    { url: `${SITE_URL}/auth`, priority: 0.5 },
  ];
}
