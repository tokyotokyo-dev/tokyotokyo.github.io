import { jsx as reactJsx, jsxs as reactJsxs, Fragment } from 'react/jsx-runtime'
import { t } from '../preferences'
export { Fragment }
export type { JSX } from 'react'

export function localizeProps(type: unknown, props: unknown) {
  if ((typeof type !== 'string' && type !== Fragment) || !props || typeof props !== 'object') return props
  if (('data-localize' in props && (props['data-localize'] === false || props['data-localize'] === 'false')) || ('translate' in props && props.translate === 'no')) return props
  const next = { ...props }
  const source = next as Record<string, unknown>
  for (const name of ['aria-label', 'aria-valuetext', 'title', 'placeholder', 'alt']) if (typeof source[name] === 'string') source[name] = t(source[name] as string)
  const text = (child: unknown): unknown => typeof child === 'string' ? t(child) : Array.isArray(child) ? child.map(text) : child
  if ('children' in source) source.children = text(source.children)
  return next
}
export const jsx: typeof reactJsx = (type, props, key) => reactJsx(type, localizeProps(type, props), key)
export const jsxs: typeof reactJsxs = (type, props, key) => reactJsxs(type, localizeProps(type, props), key)
