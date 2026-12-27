import MarkdownPreview from '../markdown-preview.jsx';

// The UIW source editor receives "source". Split view and reading mode
// already use the application's Markdown renderer and its content rules.
export default function EditorMarkdownPreview({source=''}){
 return <MarkdownPreview value={source}/>;
}
