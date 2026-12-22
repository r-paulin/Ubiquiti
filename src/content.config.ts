import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const slides = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/slides' }),
  schema: ({ image }) =>
    z.object({
      order: z.number().int().positive(),
      title: z.string().min(1),
      section: z.string().optional(),
      asset: z
        .discriminatedUnion('kind', [
          z.object({
            kind: z.literal('image'),
            src: image(),
            alt: z.string().min(1),
            fit: z.enum(['cover', 'contain']).default('cover'),
          }),
          z.object({
            kind: z.literal('video'),
            // File name inside public/videos/ (served as-is, compress before commit).
            file: z.string().min(1),
            poster: image().optional(),
            // ambient: muted loop, autoplays while the slide is active.
            // controls: sound + native controls, no autoplay.
            mode: z.enum(['ambient', 'controls']).default('ambient'),
            alt: z.string().min(1),
          }),
        ])
        .optional(),
    }),
});

export const collections = { slides };
