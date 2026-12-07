import { ApiError } from '@/shared/api/client'
import { Input, Logo } from '@/shared/ui/kit'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'

export function useErrors() {
  const [fields, setFields] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<{ title: string; detail?: string } | null>(null)
  return {
    fields,
    message,
    clear: () => {
      setFields({})
      setMessage(null)
    },
    clearField: (k: string) => setFields(({ [k]: _, ...rest }) => rest),
    from: (e: unknown) => {
      if (e instanceof ApiError) {
        const f = e.fieldErrors
        setFields(f)
        setMessage(Object.keys(f).length ? null : { title: e.problem.title, detail: e.problem.detail ?? undefined })
      } else setMessage({ title: 'Não foi possível entrar', detail: 'Verifique a ligação e tente outra vez.' })
    },
  }
}

export function PasswordInput({ value, onChange, autoComplete, id }: { value: string; onChange: (v: string) => void; autoComplete: string; id?: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <Input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} className="pr-10" />
      <button
        type="button"
        onClick={() => setShow((x) => !x)}
        aria-label={show ? 'Esconder a senha' : 'Mostrar a senha'}
        className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted hover:text-navy"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}

export function Header({
  title,
  subtitle,
  back,
}: {
  title: string
  subtitle: ReactNode
  back?: { to: string; label: string } | { onClick: () => void; label: string }
}) {
  return (
    <>
      <Logo variant="horizontal" className="mb-8 h-9 w-auto lg:hidden" />
      {back &&
        ('to' in back ? (
          <Link to={back.to} className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-electric">
            <ArrowLeft className="size-4" /> {back.label}
          </Link>
        ) : (
          <button type="button" onClick={back.onClick} className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-electric">
            <ArrowLeft className="size-4" /> {back.label}
          </button>
        ))}
      <h2 className="text-[26px] font-bold text-navy">{title}</h2>
      <p className="mt-1 text-sm text-muted">{subtitle}</p>
    </>
  )
}
