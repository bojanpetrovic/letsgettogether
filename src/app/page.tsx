import Link from "next/link";
import { FullscreenTip } from "@/components/FullscreenTip";
import { RefreshButton } from "@/components/RefreshButton";
import { GAMES } from "@/games/registry";

export default function Home() {
  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-5"
      style={{
        paddingTop: "calc(env(safe-area-inset-top) + 2rem)",
        paddingBottom: "calc(env(safe-area-inset-bottom) + 2rem)",
      }}
    >
      <header>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Let&apos;s Get Together
          </h1>
          <div className="pt-1.5">
            <RefreshButton />
          </div>
        </div>
        <p className="mt-2 text-white/60">
          Party games for one phone and lots of fingers.
        </p>
      </header>

      <ul className="flex flex-col gap-4">
        {GAMES.map((game) => (
          <li key={game.slug}>
            <Link
              href={`/games/${game.slug}`}
              className="flex items-center gap-4 rounded-3xl bg-white/5 p-4 ring-1 ring-white/10 transition active:scale-[0.98] active:bg-white/10"
            >
              <div className="grid h-16 w-16 shrink-0 grid-cols-2 gap-1.5 rounded-2xl bg-black/40 p-2.5">
                {game.colors.map((c, i) => (
                  <span key={i} className="rounded-md" style={{ background: c }} />
                ))}
              </div>
              <div className="min-w-0">
                <h2 className="text-xl font-bold">{game.title}</h2>
                <p className="text-sm text-white/60">{game.tagline}</p>
                <p className="mt-1 text-xs font-semibold uppercase tracking-widest text-white/40">
                  {game.players}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      <FullscreenTip />
    </main>
  );
}
