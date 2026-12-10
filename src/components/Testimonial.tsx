type Props = {
  quote: React.ReactNode;
  name: string;
  detail?: string;
  className?: string;
};

/** A short quote from a real Braun Board user, shared with their OK. */
export function Testimonial({ quote, name, detail, className = "" }: Props) {
  return (
    <figure className={`rounded-2xl border border-line bg-surface p-5 sm:p-6 ${className}`}>
      <blockquote className="text-[17px] leading-relaxed text-ink">
        <span aria-hidden="true" className="mr-0.5 font-bold text-accent">&ldquo;</span>
        {quote}
        <span aria-hidden="true" className="ml-0.5 font-bold text-accent">&rdquo;</span>
      </blockquote>
      <figcaption className="mt-3 text-sm text-ink-3">
        <span className="font-semibold text-ink">{name}</span>
        {detail ? <>, {detail}</> : null}
      </figcaption>
    </figure>
  );
}
