import type { ReactNode } from "react";
import JoinFree from "@/components/JoinFree";

type Props = {
  sourcePath: string;
  country?: string;
  locale?: string;
  enabled?: boolean;
  surface?: "blog" | "about" | "home" | "country";
  ctaId?: string;
  headline?: ReactNode;
  microcopy?: string;
  /** Section id; defaults to "join-free" (footer "Join free" anchor target). */
  sectionId?: string;
};

/**
 * Blog/About newsletter signup — always marketing_consent=true.
 */
export default function NewsletterSubscribe({
  sourcePath,
  country,
  locale = "en",
  enabled = true,
  surface = "blog",
  ctaId = "blog_end",
  headline = (
    <>
      Get <em>Swear Word of the Week</em> emails: a phrase plus a cultural note.
    </>
  ),
  microcopy = "Free. Unsubscribe anytime. We never sell your email.",
  sectionId = "join-free",
}: Props) {
  return (
    <section id={sectionId} className="py-10 border-t border-gray-200" aria-label="Join free">
      <div className="container max-w-xl mx-auto">
        <JoinFree
          mode="newsletter"
          surface={surface}
          ctaId={ctaId}
          country={country}
          headline={headline}
          microcopy={microcopy}
          enabled={enabled}
          locale={locale}
          sourcePath={sourcePath}
          showBookLink
          bookLinkLabel="Get the book on Kindle →"
        />
      </div>
    </section>
  );
}
