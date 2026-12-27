import {fileURLToPath} from 'node:url';

// Only the no-highlight editor's embedded preview is adapted. Keep the
// original toolbar, source editor and the separate rich-text editor intact.
export const v3PreviewAlias={
 '@uiw/react-markdown-preview/nohighlight':fileURLToPath(new URL('../src/components/EditorMarkdownPreview.jsx',import.meta.url))
};
