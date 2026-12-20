// Runs the Maven wrapper of the server with the given arguments, e.g. `node scripts/run-maven.mjs test`.
import { join } from 'node:path'
import { mavenWrapper, root, run } from './lib.mjs'

process.exit(await run(mavenWrapper, process.argv.slice(2), { cwd: join(root, 'server') }))
