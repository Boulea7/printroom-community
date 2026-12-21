// Flowbite Icons © 2024 Themesberg, MIT (see LICENSE.flowbite-icons).
// Original paths, adapted to JSX: src/outline/arrows/{refresh,undo}.svg
// https://github.com/themesberg/flowbite-icons/tree/4f85985690fdd553e029f7415d90d32142bb5452/src/outline/arrows
const rotation =
  'M17.651 7.65a7.131 7.131 0 0 0-12.68 3.15M18.001 4v4h-4m-7.652 8.35a7.13 7.13 0 0 0 12.68-3.15M6 20v-4h4'
const undo = 'M3 9h13a5 5 0 0 1 0 10H7M3 9l4-4M3 9l4 4'

export function PrinterViewIcon({ reset }) {
  return (
    <svg aria-hidden="true" focusable="false" width="24" height="24" fill="none" viewBox="0 0 24 24">
      <path
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d={reset ? undo : rotation}
      />
    </svg>
  )
}
