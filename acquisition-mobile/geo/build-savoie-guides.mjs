import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const guideSlugs = [
  'combien-coute-site-internet-savoie',
  'site-internet-artisan-haute-savoie',
  'creation-site-internet-savoie-comparatif',
];
export const revision = '2026-12-02';
const root = fileURLToPath(new URL('../../', import.meta.url));

// Build the actual Astro pages at their canonical paths without expanding the local catalogue.
export async function buildGuides(output) {
  const {build} = await import('astro');
  const parent = join(root, '.cms');
  await mkdir(parent, {recursive:true});
  const project = await mkdtemp(join(parent, 'guide-pages-'));
  const srcDir = join(project, 'src');
  try {
    await mkdir(join(srcDir, 'pages/journal'), {recursive:true});
    for (const slug of guideSlugs) {
      const component = '/src/pages/journal/' + slug + '.astro';
      await writeFile(join(srcDir, 'pages/journal', slug + '.astro'),
        '---\nimport Guide from "' + component + '";\n---\n<Guide />\n');
    }
    await build({root, srcDir, outDir:resolve(output), publicDir:join(project,'empty-public'),
      cacheDir:join(project,'cache'), logLevel:'error'});
  } finally {
    await rm(project, {recursive:true, force:true});
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await buildGuides(resolve(process.argv[2] || '.cms/guides-savoie'));
}
