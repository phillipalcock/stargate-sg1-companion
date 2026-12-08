import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const episodes = defineCollection({
  loader: glob({ pattern: '**/[!_]*.md', base: './src/content/episodes' }),
  schema: z.object({
    title: z.string(),
    code: z.string(),
    season: z.number(),
    episode: z.number(),
    airDate: z.string().default(''),
    writer: z.string().default(''),
    director: z.string().default(''),
    productionCode: z.string().default(''),
    runtime: z.number().default(0),
    tvmazeRating: z.number().default(0),
    image: z.string().default(''),
    watched: z.boolean().default(false),
    watchedDate: z.string().default(''),
    rating: z.number().default(0),
    planet: z.array(z.string()).default([]),
    characters: z.array(z.string()).default([]),
    races: z.array(z.string()).default([]),
    technology: z.array(z.string()).default([]),
    arc: z.array(z.string()).default([]),
    concepts: z.array(z.string()).default([]),
  }),
});

const library = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/library' }),
  schema: z.object({
    name: z.string(),
    slug: z.string(),
    category: z.string(),
    actor: z.string().default(''),
    faction: z.string().default(''),
    gateAddress: z.string().default(''),
    firstEpisode: z.string().default(''),
    lastEpisode: z.string().default(''),
    episodeCount: z.number().default(0),
  }),
});

export const collections = { episodes, library };
