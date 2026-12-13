import { Logo } from "@/components/logo";

export default function LayoutAcceso({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-8">
      <div className="mb-8 flex items-center gap-3">
        <Logo className="h-14 w-24 rounded-2xl shadow-lg shadow-primary/30" />
        <div>
          <h1 className="font-display text-2xl font-bold leading-tight">BITACORA</h1>
          <p className="text-sm text-soft">Transportes</p>
        </div>
      </div>
      <section className="rounded-2xl border border-line bg-surface p-6 card-shadow">{children}</section>
    </main>
  );
}
