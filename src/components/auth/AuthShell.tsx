import { Logo } from '@/shared/ui/kit'
import { BadgeCheck } from 'lucide-react'
import type { ReactNode } from 'react'

export function AuthShell({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(380px,0.9fr)_1.1fr]">
      <section className="relative hidden overflow-hidden bg-navy px-12 py-12 text-white lg:flex lg:flex-col">
        <Logo variant="vertical-inverse" className="w-64" />
        <div className="mt-auto max-w-md">
          <div className="brand-ribbon mb-6 w-16 rounded-full" />
          <h1 className="text-[34px] leading-[1.1] font-bold tracking-[-0.01em]">Mobilidade transformada em meio publicitário mensurável.</h1>
          <ul className="mt-8 space-y-3 text-[15px] text-white/75">
            {[
              'Inventário de veículos por região e categoria',
              'Termos aceites e matrículas confirmadas',
              'Fotos com prova de captura, GPS e quilometragem',
              'Pagamentos validados e preparados em lote',
            ].map((t) => (
              <li key={t} className="flex items-start gap-3">
                <BadgeCheck className="mt-0.5 size-5 shrink-0 text-turquoise" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <svg className="pointer-events-none absolute -right-24 -bottom-24 size-[420px] opacity-[0.07]" viewBox="0 0 200 200" aria-hidden>
          <path d="M10 170 C 60 20, 140 20, 190 170" stroke="#57D5FD" strokeWidth="26" fill="none" strokeLinecap="round" />
        </svg>
      </section>

      <section className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className={narrow ? 'mx-auto w-full max-w-[400px]' : 'mx-auto w-full max-w-[640px]'}>{children}</div>
      </section>
    </div>
  )
}
