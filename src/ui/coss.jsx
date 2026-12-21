// cosscom/ui MIT. See LICENSE.coss, ../upstream/coss/manifest.json and docs/components.md.
import { mergeProps } from '@base-ui/react/merge-props'
import { Button } from '../upstream/coss/ui/button'

export * from '../upstream/coss/ui/accordion'
export * from '../upstream/coss/ui/alert-dialog'
export * from '../upstream/coss/ui/alert'
export * from '../upstream/coss/ui/autocomplete'
export * from '../upstream/coss/ui/avatar'
export * from '../upstream/coss/ui/badge'
export * from '../upstream/coss/ui/breadcrumb'
export * from '../upstream/coss/ui/button'
export * from '../upstream/coss/ui/calendar'
export * from '../upstream/coss/ui/card'
export * from '../upstream/coss/ui/checkbox-group'
export * from '../upstream/coss/ui/checkbox'
export * from '../upstream/coss/ui/collapsible'
export * from '../upstream/coss/ui/combobox'
export * from '../upstream/coss/ui/command'
export * from '../upstream/coss/ui/composer'
export * from '../upstream/coss/ui/context-menu'
export * from '../upstream/coss/ui/dialog'
export * from '../upstream/coss/ui/drawer'
export * from '../upstream/coss/ui/empty'
export * from '../upstream/coss/ui/field'
export * from '../upstream/coss/ui/fieldset'
export * from '../upstream/coss/ui/form'
export * from '../upstream/coss/ui/frame'
export * from '../upstream/coss/ui/group'
export * from '../upstream/coss/ui/input-group'
export * from '../upstream/coss/ui/input'
export * from '../upstream/coss/ui/kbd'
export * from '../upstream/coss/ui/label'
export * from '../upstream/coss/ui/menu'
export * from '../upstream/coss/ui/meter'
export * from '../upstream/coss/ui/number-field'
export * from '../upstream/coss/ui/otp-field'
export * from '../upstream/coss/ui/pagination'
export * from '../upstream/coss/ui/popover'
export * from '../upstream/coss/ui/preview-card'
export * from '../upstream/coss/ui/progress'
export * from '../upstream/coss/ui/radio-group'
export * from '../upstream/coss/ui/scroll-area'
export * from '../upstream/coss/ui/segmented-control'
export * from '../upstream/coss/ui/select'
export * from '../upstream/coss/ui/separator'
export * from '../upstream/coss/ui/sheet'
export * from '../upstream/coss/ui/sidebar'
export * from '../upstream/coss/ui/skeleton'
export * from '../upstream/coss/ui/slider'
export * from '../upstream/coss/ui/spinner'
export * from '../upstream/coss/ui/switch'
export * from '../upstream/coss/ui/table'
export * from '../upstream/coss/ui/tabs'
export * from '../upstream/coss/ui/textarea'
export * from '../upstream/coss/ui/toast'
export * from '../upstream/coss/ui/toggle-group'
export * from '../upstream/coss/ui/toggle'
export * from '../upstream/coss/ui/toolbar'
export * from '../upstream/coss/ui/tooltip'

export { useCopyToClipboard } from '../upstream/coss/hooks/use-copy-to-clipboard'
// Native form submission for the plain textarea editor. Rich editors import ComposerSubmit directly.
export function ComposerSubmit({ disabled, className, style, render, ref, ...props }) {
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
