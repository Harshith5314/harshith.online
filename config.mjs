import config from './src/data/site.json' with { type: 'json' }
export const site = new URL((process.env.SITE_URL || config.url).replace(/\/+$/, '') + '/')
