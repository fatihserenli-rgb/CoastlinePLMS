import { createTheme, type MantineColorsTuple } from '@mantine/core'

// Navy of the RAD mock-ups (Figures 3.16 – 3.19); shade 8 is the main colour.
const navy: MantineColorsTuple = [
  '#edf2f8',
  '#d9e2ee',
  '#b0c3dc',
  '#84a2c9',
  '#5f86b9',
  '#4874af',
  '#3b6aab',
  '#2d5996',
  '#1e3a5f',
  '#152b47',
]

export const theme = createTheme({
  primaryColor: 'navy',
  primaryShade: 8,
  colors: { navy },
  defaultRadius: 'md',
  fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
})
