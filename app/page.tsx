import { Suspense } from 'react';
import { connection } from 'next/server';
import { Dashboard } from '@/components/dashboard';
import { DashboardSkeleton } from '@/components/dashboard-skeleton';
import { Icons } from '@/components/ui';
import { getMarketOverview, getNews, getPriceHistory } from '@/lib/market';

const RAIL_LINKS = [
  { href: '#ask', label: 'Ask', icon: Icons.mic },
  { href: '#overview', label: 'Indexes', icon: Icons.grid },
  { href: '#portfolio', label: 'My portfolio', icon: Icons.wallet },
  { href: '#trend', label: 'Trend', icon: Icons.trend },
  { href: '#movers', label: 'Movers', icon: Icons.bars },
  { href: '#focus', label: 'Headlines', icon: Icons.news },
  { href: '#about', label: 'About', icon: Icons.info },
];

export default function Home() {
  return (
    <div className="relative mx-auto flex w-full max-w-[1520px] flex-1 gap-4 p-3 sm:p-4">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="ambient-grid-mask">
          <div className="ambient-grid" />
        </div>
        <div className="ambient-blob ambient-blob-1" />
        <div className="ambient-blob ambient-blob-2" />
        <div className="ambient-blob ambient-blob-3" />
      </div>

      <nav
        aria-label="Sections"
        className="panel sticky top-4 hidden h-[calc(100dvh-2rem)] w-[68px] shrink-0 flex-col items-center gap-2 py-5 lg:flex"
      >
        <span aria-hidden className="mb-4 grid size-9 place-items-center rounded-full border border-silver/30">
          <span className="size-2 rounded-full bg-accent shadow-[0_0_12px_var(--accent)]" />
        </span>
        {RAIL_LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            title={link.label}
            aria-label={link.label}
            className="grid size-11 place-items-center rounded-2xl text-dim transition-[color,background-color,transform] duration-200 hover:scale-105 hover:bg-panel-soft hover:text-foreground active:scale-95"
          >
            {link.icon}
          </a>
        ))}
      </nav>

      <div className="min-w-0 flex-1">
        <Suspense fallback={<DashboardSkeleton />}>
          <DashboardLoader />
        </Suspense>

        <footer id="about" className="mt-6 scroll-mt-6 grid gap-4 px-1 pb-4 text-xs leading-relaxed text-dim md:grid-cols-2">
          <p>
            <span className="text-muted">How it works.</span> Your browser turns your voice into text, an AI assistant
            looks up live data from Yahoo Finance (with Finnhub as a backup), and then explains it in plain English.
            Prices can be delayed by 15 minutes or more.
          </p>
          <p>
            <span className="text-muted">Not financial advice.</span> This app teaches how markets work. It doesn’t know
            your situation and won’t tell you what to buy or sell. Talk to a licensed professional or a trusted adult
            before investing real money.
          </p>
        </footer>
      </div>
    </div>
  );
}

async function DashboardLoader() {
  await connection();
  const [overview, history, news] = await Promise.allSettled([
    getMarketOverview(),
    getPriceHistory('^GSPC', '1m'),
    getNews(null, 6),
  ]);
  const value = <T,>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : null);
  return (
    <Dashboard initialOverview={value(overview)} initialHistory={value(history)} initialNews={value(news)} />
  );
}
