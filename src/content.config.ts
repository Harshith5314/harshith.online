import { defineCollection, z } from 'astro:content'
import { glob, file } from 'astro/loaders'
import { resource, tool } from './lib/schema'
const posts = (folder: string) =>
  defineCollection({
    loader: glob({ base: 'src/content/' + folder, pattern: '*.md' }),
    schema: z.object({
      title: z.string(),
      date: z.string().date(),
      level: z.string().default('Beginner'),
    }),
  })
export const collections = {
  guides: posts('guides'),
  news: posts('news'),
  resources: defineCollection({ loader: file('src/data/resources.json'), schema: resource }),
  tools: defineCollection({ loader: file('src/data/tools.json'), schema: tool }),
}
