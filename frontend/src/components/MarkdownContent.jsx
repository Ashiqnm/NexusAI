import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/**
 * Safe Markdown renderer for AI answers.
 *
 * Why this is safe:
 *  - react-markdown builds React elements; it never uses dangerouslySetInnerHTML.
 *  - We do NOT add the rehype-raw plugin, so raw HTML such as <script> or
 *    <img onerror=...> in a model reply is never turned into real elements.
 *    `skipHtml` makes that explicit: HTML in the reply is dropped.
 *  - Links with dangerous schemes (javascript:) are removed by react-markdown's
 *    default URL sanitiser.
 *
 * Extra hardening for AI output:
 *  - Images are NOT loaded. A model (or injected text in a document it read)
 *    could embed an image URL that leaks data to another server when the
 *    browser fetches it. We show the alt text instead.
 *  - Links open in a new tab with rel="noopener noreferrer".
 *
 * remark-gfm adds tables, strikethrough and task lists (common in
 * business-intelligence answers).
 */
const components = {
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
  img: ({ alt }) => (alt ? <span className="md-image-blocked">[image: {alt}]</span> : null),
  // Wide tables scroll sideways inside their own box instead of breaking the layout.
  table: ({ node, ...props }) => (
    <div className="table-scroll">
      <table {...props} />
    </div>
  ),
}

export default function MarkdownContent({ children }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
        {children}
      </ReactMarkdown>
    </div>
  )
}
