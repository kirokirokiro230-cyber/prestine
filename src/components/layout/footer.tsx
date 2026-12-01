import Link from "next/link";
import {
  InstagramLogo,
  PinterestLogo,
  YoutubeLogo,
} from "@phosphor-icons/react/dist/ssr";
import type { NavColumn } from "@/lib/navigation";
import type { StoreSettings } from "@/lib/types";
import { Logo } from "./logo";

/**
 * Site footer.
 *
 * Every value comes from live settings, so changing the free-shipping threshold or a
 * social URL in admin updates the footer without a deploy.
 */
export function Footer({
  settings,
  columns,
}: {
  settings: StoreSettings;
  columns: NavColumn[];
}) {
  const year = new Date().getFullYear();

  const socials = [
    { label: "Instagram", href: settings.social.instagram, Icon: InstagramLogo },
    { label: "Pinterest", href: settings.social.pinterest, Icon: PinterestLogo },
    { label: "YouTube", href: settings.social.youtube, Icon: YoutubeLogo },
  ].filter((social) => Boolean(social.href));

  return (
    <footer className="theme-black relative mt-28 overflow-hidden bg-inverse text-on-inverse">
      {/* Link columns */}
      <div className="page-gutter mx-auto max-w-page py-14">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_repeat(3,1fr)] lg:gap-12">
          <div>
            <Logo name={settings.name} size="sm" className="text-on-inverse" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-on-inverse/75">
              {settings.description}
            </p>

            {socials.length > 0 ? (
              <ul className="mt-6 flex items-center gap-1">
                {socials.map(({ label, href, Icon }) => (
                  <li key={label}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label={`${settings.name} on ${label} (opens in a new tab)`}
                      className="grid size-11 place-items-center rounded-full text-on-inverse/75 transition-colors hover:bg-on-inverse/10 hover:text-on-inverse"
                    >
                      <Icon size={18} aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {columns.map((column) => (
            <nav key={column.heading} aria-label={column.heading}>
              <h3 className="text-2xs font-medium uppercase tracking-[0.12em] text-on-inverse/60 mb-4">
                {column.heading}
              </h3>
              <ul className="flex flex-col gap-2.5">
                {column.links.map((link) => (
                  <li key={link.href + link.label}>
                    <Link
                      href={link.href}
                      className="link-underline text-sm text-on-inverse/80 transition-colors hover:text-on-inverse"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>

      {/* Legal strip */}
      <div className="border-t border-on-inverse/15">
        <div className="page-gutter mx-auto flex max-w-page flex-col gap-4 py-6 text-xs text-on-inverse/65 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {settings.legalName}. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span>{settings.address}</span>
            {settings.phone ? (
              <a
                href={`tel:${settings.phone.replace(/\s/g, "")}`}
                className="link-underline"
              >
                {settings.phone}
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
