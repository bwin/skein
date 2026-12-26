import { memo, useMemo } from 'react'
import { markdownToHtml } from '../markdown'

interface MarkdownProps {
  text: string
  className?: string
}

/** Memoised: the transcript renders again on every event, its texts rarely change. */
export const Markdown = memo(function Markdown({ text, className }: MarkdownProps) {
  const html = useMemo(() => markdownToHtml(text), [text])
  const classes = className ? `${className} markdown` : 'markdown'
  return <div className={classes} dangerouslySetInnerHTML={{ __html: html }} />
})
