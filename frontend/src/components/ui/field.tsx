import { useId, type ComponentProps, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** A label that is always there, a line of help if it's needed, and what's wrong right under the field. */
type Common = { label: string; help?: ReactNode; problem?: string | undefined; tall?: boolean }

export function Field({ label, help, problem, tall, className, id, ...props }: Common & ComponentProps<'input'>) {
  const made = useId()
  const own = id ?? made
  return (
    <Wrap id={own} label={label} help={help} problem={problem}>
      <input id={own} className={cn('input', tall && 'input-tall', className)} aria-invalid={problem ? true : undefined} aria-describedby={cn(help && `${own}-help`, problem && `${own}-problem`) || undefined} {...props} />
    </Wrap>
  )
}

export function Area({ label, help, problem, className, id, ...props }: Common & ComponentProps<'textarea'>) {
  const made = useId()
  const own = id ?? made
  return (
    <Wrap id={own} label={label} help={help} problem={problem}>
      <textarea id={own} className={cn('input', className)} aria-invalid={problem ? true : undefined} aria-describedby={cn(help && `${own}-help`, problem && `${own}-problem`) || undefined} {...props} />
    </Wrap>
  )
}

export function Pick({ label, help, problem, className, id, children, ...props }: Common & ComponentProps<'select'>) {
  const made = useId()
  const own = id ?? made
  return (
    <Wrap id={own} label={label} help={help} problem={problem}>
      <select id={own} className={cn('input', className)} aria-invalid={problem ? true : undefined} aria-describedby={cn(help && `${own}-help`, problem && `${own}-problem`) || undefined} {...props}>
        {children}
      </select>
    </Wrap>
  )
}

function Wrap({ id, label, help, problem, children }: { id: string; label: string; help?: ReactNode; problem?: string | undefined; children: ReactNode }) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {help && (
        <span className="help" id={`${id}-help`}>
          {help}
        </span>
      )}
      {children}
      {problem && (
        <p className="problem" id={`${id}-problem`}>
          {problem}
        </p>
      )}
    </div>
  )
}
