/** Initials for the avatar: "Ayşe Yılmaz" -> "AY". */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name
}

/** Greeting of the dashboard (Figure 3.16: "Good evening, Ayşe"). */
export function greeting(hour: number) {
  return hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}
