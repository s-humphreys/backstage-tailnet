// Does what the README says for the older frontend system.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const src = join(process.argv[2], 'packages/app/src');

function edit(file, ...changes) {
  let text = readFileSync(join(src, file), 'utf8');
  for (const [before, after] of changes) {
    if (!text.includes(before)) throw new Error(`${file} has no ${before}`);
    text = text.replace(before, after);
  }
  writeFileSync(join(src, file), text);
}

edit(
  'App.tsx',
  [
    "import { apis } from './apis';",
    "import { TailnetPage } from 'backstage-plugin-tailnet';\nimport { apis } from './apis';",
  ],
  [
    '  </FlatRoutes>',
    '    <Route path="/tailnet" element={<TailnetPage />} />\n  </FlatRoutes>',
  ],
);
edit(
  'components/Root/Root.tsx',
  [
    'import ',
    "import AccountTreeIcon from '@material-ui/icons/AccountTree';\nimport ",
  ],
  [
    '<SidebarItem icon={LibraryBooks}',
    '<SidebarItem icon={AccountTreeIcon} to="tailnet" text="Tailnet" />\n        <SidebarItem icon={LibraryBooks}',
  ],
);
