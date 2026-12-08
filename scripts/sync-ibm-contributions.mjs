// Saves this year's github.ibm.com contribution counts to data/ibm-contributions.json,
// which generate-contribution-constellation.mjs merges into the constellation.
//
// github.ibm.com is only reachable on IBM's network, so GitHub Actions can't fetch
// it: run this locally (while on IBM's network/VPN), then commit and push the JSON.
// Only per-day counts are stored, with no repository or organization names.
//
// Requires `gh auth login --hostname github.ibm.com`, plus "Include private
// contributions on my profile" enabled in github.ibm.com settings: the API reports
// only what others can see on your profile, so without it private work is left out.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HOST = process.env.IBM_GH_HOST || 'github.ibm.com'
const YEAR = new Date().getUTCFullYear()
const OUT = fileURLToPath(new URL('../data/ibm-contributions.json', import.meta.url))

const query = `query($from: DateTime!, $to: DateTime!) {
  viewer {
    contributionsCollection(from: $from, to: $to) {
      restrictedContributionsCount
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
  }
}`

let raw
try {
  raw = execFileSync(
    'gh',
    ['api', '--hostname', HOST, 'graphql', '-f', `query=${query}`, '-f', `from=${YEAR}-01-01T00:00:00Z`, '-f', `to=${YEAR}-12-31T23:59:59Z`],
    { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] }
  )
} catch (err) {
  console.error(`Could not query ${HOST}. Are you on IBM's network and logged in with \`gh auth login --hostname ${HOST}\`?`)
  console.error(String(err.stderr || err.message).trim())
  process.exit(1)
}

const { data, errors } = JSON.parse(raw)
if (errors?.length) {
  console.error(`${HOST} returned errors:`, JSON.stringify(errors))
  process.exit(1)
}

const collection = data.viewer.contributionsCollection
const days = {}
for (const week of collection.contributionCalendar.weeks) {
  for (const day of week.contributionDays) {
    if (day.contributionCount > 0) days[day.date] = day.contributionCount
  }
}
const total = collection.contributionCalendar.totalContributions

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify({ year: YEAR, total, days }, null, 2) + '\n')
console.log(`Wrote data/ibm-contributions.json (${total} contributions on ${HOST} in ${YEAR})`)

if (collection.restrictedContributionsCount === 0) {
  console.warn(
    `Note: ${HOST} reported no private contributions. If that's wrong, enable ` +
      '"Include private contributions on my profile" in your profile settings there and rerun.'
  )
}
