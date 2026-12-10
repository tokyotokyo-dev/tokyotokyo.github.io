import { jsxDEV as reactJsxDEV, Fragment } from 'react/jsx-dev-runtime'
import { localizeProps } from './jsx-runtime'
export { Fragment }
export type { JSX } from 'react'
export const jsxDEV: typeof reactJsxDEV = (type, props, key, isStaticChildren, source, self) => reactJsxDEV(type, localizeProps(type, props), key, isStaticChildren, source, self)
