import type { Session, Commit } from './api'
export type Fields = Record<string, string>
export type Pref = { visible: string[]; publish: boolean; digest: boolean; complete: boolean }
export type Meta = {
  alias?: string
  description?: string
  collection?: string
  tags?: string
  notes?: string
  pin?: boolean
  favorite?: boolean
  archived?: boolean
  showcase?: boolean
  autoScan?: boolean
}
export type Stat = {
  files: number
  lines: number
  edges: number
  groups: number
  cycles: number
  health: number
  problems: number
  duplicates: number
  langs: Record<string, number>
  commits: Omit<Commit, 'message'>[]
  repo: string
  private: boolean
  packages: string[]
  versions: Record<string, { declared?: string; locked?: string }>
  dna: string
  complexity: number
  hashes: Record<string, string[]>
  priorities: {
    path: string
    score: number
    syntax: boolean
    cycle: boolean
    complexity: number
    imports: number
  }[]
}
export type Snapshot = {
  id: string
  name: string
  meta: Meta
  stats: Stat
  created: number
  opened: number
}
export type Practice = {
  id: string
  question: string
  project: string
  evidence: {
    path: string
    line: number
    incoming: number
    outgoing: number
    complexity: number
    cycle: boolean
  }
  excerpt?: string
  track: string
  level: string
  ai: boolean
  answer?: string
  feedback?: string
  checks?: Record<string, boolean>
  elapsed?: number
  seconds: number
  terms?: string[]
}
export type Desk = {
  handle: string
  fields: Fields
  options: Partial<Pref>
  rows: Snapshot[]
  linked: string[]
  assets: string[]
  awards: { title: string; created: number }[]
  alerts: { id: string; title: string; text: string; created: number; seen: number }[]
  interviews: { id: string; created: number; record: Practice }[]
}
export type Props = {
  data: Desk
  session: Session
  reload: (message?: string) => Promise<void>
  fail: (text: string) => void
  preview: boolean
}
export const nameOf = (r: Snapshot) => r.meta.alias || r.name
export const fmt = (n: number) => n.toLocaleString()
export const stamp = (n: number) =>
  n
    ? new Date(n * 1000).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—'
export const langs: Record<string, string> = {
  js: '#ffd86b',
  ts: '#7b9aff',
  tsx: '#55e3ff',
  py: '#6ee7bb',
  java: '#fc9575',
  cpp: '#ed94ef',
}
export const major = (r: Snapshot) =>
  Object.entries(r.stats.langs).sort((a, b) => b[1] - a[1])[0]?.[0] || 'ts'
export const tint = (r: Snapshot) => langs[major(r)] || '#ae88ff'
export const deps = (r: Snapshot) =>
  Array.from(new Set([...r.stats.packages, ...Object.keys(r.stats.versions)]))
export const common = (a: Snapshot, b: Snapshot) => {
  const set = new Set(deps(b))
  return deps(a).filter((k) => set.has(k))
}
export const tabs = {
  Basics: {
    name: 'Display name',
    bio: 'About me',
    phone: 'Phone',
    birthday: 'Date of birth',
    gender: 'Gender',
    pronouns: 'Pronouns',
    city: 'City',
    state: 'State',
    country: 'Country',
    language: 'Preferred language',
    zone: 'Time zone',
  },
  Education: {
    university: 'College or university',
    degree: 'Degree',
    department: 'Department',
    specialization: 'Specialization',
    semester: 'Semester',
    graduation: 'Graduation year',
    cgpa: 'CGPA',
    scale: 'Grading scale',
    certificates: 'Certifications',
    achievements: 'Academic achievements',
    courses: 'Courses',
  },
  Career: {
    role: 'Current role',
    experience: 'Experience level',
    skills: 'Skills',
    languages: 'Programming languages',
    frameworks: 'Frameworks',
    databases: 'Databases',
    cloud: 'Cloud platforms',
    tools: 'Tools',
    interests: 'Interests',
    goals: 'Career goals',
    roles: 'Preferred job roles',
    availability: 'Work availability',
    internships: 'Internships',
    employment: 'Employment history',
  },
  Links: {
    github: 'GitHub',
    linkedin: 'LinkedIn',
    leetcode: 'LeetCode',
    codechef: 'CodeChef',
    codeforces: 'Codeforces',
    hackerrank: 'HackerRank',
    portfolio: 'Portfolio',
    website: 'Website',
  },
}
export const labels: Fields = Object.assign({}, ...Object.values(tabs))
export const fileUrl = (kind: string, handle = '', v = 0) =>
  '/api/desk/media/' + kind + '?v=' + v + (handle ? '&handle=' + encodeURIComponent(handle) : '')
export const split = (s: string = '') =>
  s
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean)
export const complete = (f: Fields, handle: string) =>
  Math.round(
    [handle, f.name, f.bio, f.role, f.skills, f.languages, f.goals, f.interests].filter(Boolean)
      .length * 12.5,
  )
export function initials(s: string) {
  return s
    .split(' ')
    .map((v) => v[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}
