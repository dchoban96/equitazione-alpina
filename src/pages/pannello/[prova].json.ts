// Content for the panel's "prova" mode: only in preview builds (demo branches),
// where the panel has no API. It is the same list the API's /content returns,
// read from this checkout, so the panel can be tried without publishing anything.
// Production builds emit no file here.
import type { APIRoute } from 'astro';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIRS = ['src/content/it/pages', 'src/content/it/articles', 'src/content/it/galleries'];
const FILES = ['src/content/it/faq.yaml', 'src/content/it/reviews.yaml', 'src/content/it/curiosities.yaml', 'src/content/settings/site.yaml'];

export const getStaticPaths = () => (import.meta.env.MODE === 'preview' && !import.meta.env.PUBLIC_PANNELLO_API ? [{ params: { prova: 'prova' } }] : []);

export const GET: APIRoute = () => {
  const root = process.cwd();
  const read = (path: string) => ({ path, sha: 'prova', text: readFileSync(join(root, path), 'utf8') });
  const files = [...DIRS.flatMap((d) => readdirSync(join(root, d)).map((n) => read(`${d}/${n}`))), ...FILES.map(read)];
  const photos = readdirSync(join(root, 'src/assets/foto'));
  return new Response(JSON.stringify({ head: 'prova', files, photos }), { headers: { 'Content-Type': 'application/json' } });
};
