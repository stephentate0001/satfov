// Labels are placed most important first. Each tries eight places around its
// object and is left out if none is free.

export const textWidth = (text, size) => text.length * size * 0.56

export const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

// wanted: {x, y, gap, text, size, priority}. taken: boxes [x0, y0, x1, y1] to
// keep clear of. frame: the box labels must stay inside.
export function placeLabels(wanted, taken, frame) {
  const used = [...taken]
  return [...wanted].sort((a, b) => a.priority - b.priority).flatMap((label) => {
    const { x, y, gap, size, text } = label
    const d = gap * 0.75
    const places = [
      [x + gap, y + size * 0.35, 'start'], [x - gap, y + size * 0.35, 'end'],
      [x, y - gap - size * 0.25, 'middle'], [x, y + gap + size * 0.75, 'middle'],
      [x + d, y - d, 'start'], [x + d, y + d + size * 0.6, 'start'],
      [x - d, y - d, 'end'], [x - d, y + d + size * 0.6, 'end'],
    ]
    const width = textWidth(text, size)
    for (const [tx, ty, anchor] of places) {
      const left = anchor === 'start' ? tx : anchor === 'end' ? tx - width : tx - width / 2
      const box = [left, ty - size * 0.75, left + width, ty + size * 0.25]
      const inside = box[0] >= frame[0] && box[1] >= frame[1] && box[2] <= frame[2] && box[3] <= frame[3]
      if (inside && !used.some((u) => overlaps(u, box))) {
        used.push(box)
        return [{ ...label, tx, ty, anchor, box }]
      }
    }
    return []
  })
}
