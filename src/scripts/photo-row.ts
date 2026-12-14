/**
 * Dots under each .photo-row on phones, showing which photo is in view.
 * The row itself scrolls natively (CSS scroll-snap); dots are tappable.
 */
document.querySelectorAll<HTMLElement>('.photo-row').forEach((row) => {
  const dots = row.nextElementSibling as HTMLElement | null
  if (!dots?.classList.contains('photo-dots')) return
  const figs = Array.from(row.querySelectorAll('figure'))
  dots.innerHTML = figs.map(() => '<span></span>').join('')
  const marks = Array.from(dots.children) as HTMLElement[]
  const update = () => {
    const mid = row.scrollLeft + row.clientWidth / 2
    let best = 0
    figs.forEach((f, i) => {
      const c = (f as HTMLElement).offsetLeft + (f as HTMLElement).offsetWidth / 2
      const b = (figs[best] as HTMLElement).offsetLeft + (figs[best] as HTMLElement).offsetWidth / 2
      if (Math.abs(c - mid) < Math.abs(b - mid)) best = i
    })
    marks.forEach((m, i) => m.classList.toggle('is-on', i === best))
  }
  marks.forEach((m, i) => m.addEventListener('click', () => (figs[i] as HTMLElement).scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })))
  row.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true })
  update()
})
