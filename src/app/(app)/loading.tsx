/** Se muestra mientras una pantalla se carga: evita la sensación de que la aplicación se quedó pegada. */
export default function Cargando() {
  return (
    <div role="status" aria-live="polite" aria-label="Cargando" className="animate-pulse space-y-5">
      <div className="space-y-2 border-b border-line pb-5"><div className="h-3 w-24 rounded bg-surface2" /><div className="h-9 w-64 rounded bg-surface2" /><div className="h-3 w-80 max-w-full rounded bg-surface2" /></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 rounded-2xl border border-line bg-surface" />)}</div>
      <div className="rounded-2xl border border-line bg-surface p-4">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="my-3 h-5 rounded bg-surface2" />)}</div>
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
