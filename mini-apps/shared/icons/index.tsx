import type { SVGProps } from 'react'
import glyphs from './glyphs.json'

type IconProps = SVGProps<SVGSVGElement> & { size?: number | string; strokeWidth?: number }
function glyph(name: keyof typeof glyphs) {
  return function Icon({ size = 24, strokeWidth: _strokeWidth, ...props }: IconProps) {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" strokeLinecap="butt" strokeLinejoin="miter" focusable="false" aria-hidden="true" data-icon={name} {...props}><g dangerouslySetInnerHTML={{ __html: glyphs[name] }} /></svg>
  }
}
export const ArrowLeft = glyph('ArrowLeft'), ArrowRight = glyph('ArrowRight'), ArrowUp = glyph('ArrowUp'), ArrowDown = glyph('ArrowDown'), ArrowUpRight = glyph('ArrowUpRight'), ArrowLeftRight = glyph('ArrowLeftRight')
export const ChevronDown = glyph('ChevronDown'), ChevronRight = glyph('ChevronRight'), ChevronFirst = glyph('ChevronFirst')
export const Play = glyph('Play'), Pause = glyph('Pause'), Plus = glyph('Plus'), Minus = glyph('Minus'), X = glyph('X'), Check = glyph('Check')
export const RotateCcw = glyph('RotateCcw'), RotateCw = glyph('RotateCw'), Undo2 = glyph('Undo2'), Redo2 = glyph('Redo2')
export const Moon = glyph('Moon'), Sun = glyph('Sun'), Volume2 = glyph('Volume2'), VolumeX = glyph('VolumeX'), AudioLines = glyph('AudioLines'), Vibrate = glyph('Vibrate')
export const Copy = glyph('Copy'), Link = glyph('Link'), Share2 = glyph('Share2'), Upload = glyph('Upload'), Download = glyph('Download'), Settings2 = glyph('Settings2'), Shuffle = glyph('Shuffle'), Flame = glyph('Flame')
export const Move3d = glyph('Move3d'), Scan = glyph('Scan'), Pencil = glyph('Pencil'), Eraser = glyph('Eraser'), PaintBucket = glyph('PaintBucket'), Pipette = glyph('Pipette'), Trash2 = glyph('Trash2')
export const Eye = glyph('Eye'), EyeOff = glyph('EyeOff'), FlipHorizontal2 = glyph('FlipHorizontal2'), FlipVertical2 = glyph('FlipVertical2'), Grid2X2 = glyph('Grid2X2'), Layers2 = glyph('Layers2')
export const Droplets = glyph('Droplets'), Leaf = glyph('Leaf'), Fish = glyph('Fish'), Bug = glyph('Bug')
