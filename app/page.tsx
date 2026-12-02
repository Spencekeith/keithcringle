import CreateDraw from "@/components/CreateDraw";

const STEPS = [
  { title: "Add the people", body: "Households, couples or one big group. Turn rules on and off: no partners, no repeats, a kid draw, exclusions." },
  { title: "Draw names once", body: "The list is sealed the moment it's drawn. Nobody sees it, including you." },
  { title: "Send each person their link", body: "Their private page shows who they're buying for, plus that person's wishlist." },
];

export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col bg-evergreen text-cream">
      <div className="candy-stripe" />
      <div className="mx-auto flex w-full max-w-[1080px] flex-1 flex-wrap items-start gap-10 px-5 py-12 sm:px-8 sm:py-16">
        <section className="flex min-w-0 flex-[1_1_380px] flex-col gap-7">
          <div className="flex flex-col gap-3">
            <p className="text-[13px] uppercase tracking-[0.14em] text-gold">Cringle</p>
            <h1 className="font-display text-[44px] font-bold leading-[1.05] sm:text-[56px]">A gift draw nobody can peek at</h1>
            <p className="max-w-md text-[17px] leading-relaxed text-sage">
              Draw names for a family, a group of friends or an office. Everyone gets a private link with their match.
              The full list stays sealed.
            </p>
          </div>
          <ol className="flex flex-col gap-5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-cream font-display text-lg font-bold text-evergreen">{i + 1}</span>
                <span className="flex flex-col gap-1">
                  <span className="text-[17px] font-semibold">{s.title}</span>
                  <span className="text-[15px] leading-relaxed text-sage">{s.body}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="max-w-md text-[13px] leading-relaxed text-sage">
            Cringle stores first names, wishlists and notes so the links work. No emails, no accounts. Draws are
            removed about 13 months after their last round, or whenever the organizer deletes them.
          </p>
          <p className="text-[13px] text-sage">
            Got a link in a text? Open that link to see your gift tag. It&apos;s just for you.
          </p>
        </section>
        <section className="min-w-0 flex-[1_1_380px]">
          <CreateDraw />
        </section>
      </div>
    </main>
  );
}
