import type { ButtonHTMLAttributes } from "react";

/**
 * Opens a URL in a new tab from a button instead of a link: on the booth's touch screens
 * Chrome shows a link's URL under the finger, and a button shows none. In the booth the
 * shared embed script routes data-booth-href when it is a Temporal UI address, and the
 * Launchpad catches window.open for GitHub. Disabled until there is a URL.
 */
export function LinkButton({ href, onClick, ...rest }: { href?: string | null } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      data-booth-href={href || undefined}
      disabled={!href}
      onClick={(event) => {
        onClick?.(event);
        if (href) window.open(href, "_blank", "noreferrer");
      }}
    />
  );
}
