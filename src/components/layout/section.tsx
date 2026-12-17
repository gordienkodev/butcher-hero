import type { LucideIcon } from "lucide-react";

type Props = { title: string; Icon: LucideIcon; status: string; description: string };

export function Section({ title, Icon, status, description }: Props) {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">{title}</h1>
      <section className="flex flex-col items-center rounded-xl border border-slate-200 bg-white px-6 py-20 text-center">
        <div className="mb-5 rounded-2xl bg-blue-50 p-4 text-blue-600">
          <Icon size={32} strokeWidth={1.6} aria-hidden />
        </div>
        <h2 className="text-lg font-semibold">{status}</h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">{description}</p>
      </section>
    </>
  );
}
