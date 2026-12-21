/*! Adapted from cosscom/ui, see docs/components.md
MIT License

Copyright (c) 2025 coss.com and Origin UI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import { Input as InputPrimitive } from '@base-ui/react/input'
import { Field as FieldPrimitive } from '@base-ui/react/field'
import { Separator as SeparatorPrimitive } from '@base-ui/react/separator'
import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip'
import { Loader2Icon } from 'lucide-react'
const cn = (...parts) => parts.filter(Boolean).join(' ') || void 0
function Spinner({ className, ...props }) {
  return (
    <Loader2Icon
      aria-label="加载中"
      className={cn('motion-safe:animate-spin', className)}
      role="status"
      {...props}
    />
  )
}
function Button({ className, render, children, loading = false, disabled: disabledProp, ...props }) {
  const isDisabled = Boolean(loading || disabledProp)
  const typeValue = render ? void 0 : 'button'
  const defaultProps = {
    children: (
      <>
        {loading ? <span className="invisible">{children}</span> : children}
        {loading && <Spinner className="pointer-events-none absolute" data-slot="button-loading-indicator" />}
      </>
    ),
    className: cn(loading && 'relative', className),
    'aria-busy': loading || void 0,
    'aria-disabled': loading || void 0,
    'data-loading': loading ? '' : void 0,
    'data-slot': 'button',
    disabled: isDisabled,
    type: typeValue,
  }
  return useRender({
    defaultTagName: 'button',
    props: mergeProps(defaultProps, props),
    render,
  })
}
function Separator({ className, orientation = 'horizontal', ...props }) {
  return (
    <SeparatorPrimitive
      className={cn(
        'shrink-0 bg-[var(--line)] data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch',
        className,
      )}
      data-slot="separator"
      orientation={orientation}
      {...props}
    />
  )
}
function Field({ className, ...props }) {
  return (
    <FieldPrimitive.Root
      className={cn('flex flex-col items-start gap-2', className)}
      data-slot="field"
      {...props}
    />
  )
}
function FieldLabel({ className, ...props }) {
  return (
    <FieldPrimitive.Label
      className={cn(
        'inline-flex items-center gap-2 font-medium text-base/4.5 text-[var(--text)] data-disabled:opacity-64 sm:text-sm/4',
        className,
      )}
      data-slot="field-label"
      {...props}
    />
  )
}
function FieldItem({ className, ...props }) {
  return <FieldPrimitive.Item className={cn('flex', className)} data-slot="field-item" {...props} />
}
function FieldDescription({ className, ...props }) {
  return (
    <FieldPrimitive.Description
      className={cn('text-[var(--muted)] text-xs', className)}
      data-slot="field-description"
      {...props}
    />
  )
}
function FieldError({ className, ...props }) {
  return (
    <FieldPrimitive.Error
      className={cn('text-red-600 text-xs', className)}
      data-slot="field-error"
      {...props}
    />
  )
}
const FieldControl = FieldPrimitive.Control
const FieldValidity = FieldPrimitive.Validity
const TooltipCreateHandle = TooltipPrimitive.createHandle
const TooltipProvider = TooltipPrimitive.Provider
const Tooltip = TooltipPrimitive.Root
function TooltipTrigger(props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}
function TooltipPopup({
  className,
  align = 'center',
  sideOffset = 4,
  side = 'top',
  anchor,
  children,
  portalProps,
  ...props
}) {
  return (
    <TooltipPrimitive.Portal {...portalProps}>
      <TooltipPrimitive.Positioner
        align={align}
        anchor={anchor}
        className="z-50 h-(--positioner-height) w-(--positioner-width) max-w-(--available-width) transition-[top,left,right,bottom,transform] data-instant:transition-none"
        data-slot="tooltip-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <TooltipPrimitive.Popup
          className={cn(
            'relative max-w-72 origin-(--transform-origin) text-balance rounded-md bg-[var(--text)] text-[var(--bg)] text-xs shadow-sm motion-safe:transition-[scale,opacity] data-ending-style:scale-98 data-starting-style:scale-98 data-ending-style:opacity-0 data-starting-style:opacity-0 data-instant:duration-0',
            className,
          )}
          data-slot="tooltip-popup"
          {...props}
        >
          <TooltipPrimitive.Viewport className="relative px-2 py-1" data-slot="tooltip-viewport">
            {children}
          </TooltipPrimitive.Viewport>
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}
function Input({ className, size, nativeInput = false, style, ...props }) {
  const control = {
    className: cn('min-w-0', className),
    'data-slot': 'input',
    size: typeof size === 'number' ? size : void 0,
    ...props,
  }
  return nativeInput ? (
    <input {...control} style={typeof style === 'function' ? void 0 : style} />
  ) : (
    <InputPrimitive {...control} style={style} />
  )
}
function Textarea({ ref, ...props }) {
  return (
    <FieldPrimitive.Control
      ref={ref}
      value={props.value}
      defaultValue={props.defaultValue}
      disabled={props.disabled}
      id={props.id}
      name={props.name}
      render={(defaultProps) => <textarea data-slot="textarea" {...mergeProps(defaultProps, props)} />}
    />
  )
}
export {
  Button,
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldItem,
  FieldLabel,
  FieldPrimitive,
  FieldValidity,
  Input,
  Separator,
  SeparatorPrimitive,
  Spinner,
  Textarea,
  Tooltip,
  TooltipPopup as TooltipContent,
  TooltipCreateHandle,
  TooltipPopup,
  TooltipPrimitive,
  TooltipProvider,
  TooltipTrigger,
}

// The editor uses a native form and a controlled textarea.
function ComposerStatus({ className, render, ref, ...props }) {
  const defaultProps = {
    role: 'status',
    'data-slot': 'composer-status',
    className: cn('px-3 py-2 font-medium text-[var(--muted)] text-xs empty:m-0 empty:p-0', className),
  }
  return useRender({
    defaultTagName: 'div',
    render,
    ref,
    props: mergeProps(defaultProps, props),
  })
}
function ComposerActions({ className, ...props }) {
  return (
    <div
      className={cn('flex shrink-0 items-center gap-2', className)}
      data-slot="composer-actions"
      {...props}
    />
  )
}
function ComposerSubmit({ disabled, className, style, render, ref, ...props }) {
  const preserveInputFocus = (event) => {
    const input = event.currentTarget.form?.querySelector('textarea')
    if (event.button === 0 && input === event.currentTarget.ownerDocument.activeElement) {
      event.preventDefault()
    }
  }
  const defaultProps = {
    'data-slot': 'composer-submit',
    type: 'submit',
    disabled,
    onPointerDown: preserveInputFocus,
    onMouseDown: preserveInputFocus,
  }
  return (
    <Button
      {...mergeProps(defaultProps, props)}
      className={className}
      style={style}
      render={render}
      ref={ref}
    />
  )
}
export { ComposerActions, ComposerStatus, ComposerSubmit }
