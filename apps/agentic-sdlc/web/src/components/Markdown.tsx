// GitHub-flavored markdown, for comments people (and the agents) write on GitHub. Raw HTML in a
// comment is not rendered: anyone can comment on the public repo, so it shows as plain text.

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownPanel } from "../panelLinks";
import { LinkButton } from "./LinkButton";

export function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]}
        components={{ a: ({ href, children }) => {
          const panel = markdownPanel(href);
          return panel ? <LinkButton className="text-link" href={href} data-booth-workflow={panel === "temporal" ? "true" : undefined}>{children}</LinkButton> : <span>{children}</span>;
        } }}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
