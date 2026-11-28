// Shown while the first market snapshot loads on the server.
const bar = 'animate-pulse rounded-full bg-panel-soft';

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading market data">
      <div className="px-1 pb-5 pt-1">
        <div className="text-[12px] font-light uppercase tracking-[0.42em] text-silver">Terminal x26</div>
        <div className={`${bar} mt-3 h-8 w-64`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,390px)]">
        <div className="panel flex h-[420px] flex-col items-center justify-center gap-5 lg:col-start-2 lg:row-start-1">
          <div className="orb size-28 rounded-full opacity-60" />
          <div className={`${bar} h-3 w-48`} />
        </div>
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="panel h-36 space-y-4 p-5">
                <div className={`${bar} h-3 w-20`} />
                <div className={`${bar} h-7 w-28`} />
              </div>
            ))}
          </div>
          <div className="panel h-[380px] p-6">
            <div className={`${bar} h-3 w-16`} />
            <div className={`${bar} mt-3 h-6 w-40`} />
          </div>
        </div>
      </div>
    </div>
  );
}
