// Puts a signed bundle on Google Play's internal testing track, and never on another one.
//   node scripts/release/play.mjs app-release.aab
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PLAY = 'https://androidpublisher.googleapis.com'

async function ask(what, url, { token, json, ...init } = {}) {
  const headers = { ...init.headers }
  if (token) headers.authorization = `Bearer ${token}`
  if (json) headers['content-type'] = 'application/json'
  const answer = await fetch(url, {
    signal: AbortSignal.timeout(600_000),
    ...init,
    headers,
    body: json ? JSON.stringify(json) : init.body
  })
  const text = await answer.text()
  if (!answer.ok) throw new Error(`${what}: ${answer.status} ${text.slice(0, 500)}`)
  return text ? JSON.parse(text) : {}
}

/** Trades this job's GitHub identity for a Google token that lasts 15 minutes, so no Google key is kept anywhere. */
export async function signIn({ provider, account, env }) {
  const audience = `//iam.googleapis.com/${provider}`
  const github = await ask(
    'Asking GitHub who this job is',
    `${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent(`https:${audience}`)}`,
    { token: env.ACTIONS_ID_TOKEN_REQUEST_TOKEN }
  )
  const federated = await ask('Showing that to Google', 'https://sts.googleapis.com/v1/token', {
    method: 'POST',
    json: {
      grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
      requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
      subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
      subjectToken: github.value,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      audience
    }
  })
  const { accessToken } = await ask(
    `Acting as ${account}`,
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${account}:generateAccessToken`,
    {
      method: 'POST',
      token: federated.access_token,
      json: { scope: ['https://www.googleapis.com/auth/androidpublisher'], lifetime: '900s' }
    }
  )
  return accessToken
}

/** Nothing changes on Google Play until the edit is committed, so a failure on the way leaves testers what they had. */
export async function upload({ token, app, bundle, number, notes, status = 'completed' }) {
  const edits = `/androidpublisher/v3/applications/${app}/edits`
  const { id } = await ask('Starting an edit', PLAY + edits, { method: 'POST', token, json: {} })
  const edit = `${PLAY}${edits}/${id}`
  try {
    // An old run started again would otherwise take testers back to an older build.
    const { releases = [] } = await ask('Reading the internal track', `${edit}/tracks/internal`, { token })
    const newest = Math.max(0, ...releases.flatMap((release) => release.versionCodes ?? []).map(Number))
    if (newest >= Number(number)) throw new Error(`Testers already have build ${newest}, so ${number} would be older.`)
    const { versionCode } = await ask('Uploading the bundle', `${PLAY}/upload${edits}/${id}/bundles?uploadType=media`, {
      method: 'POST',
      token,
      body: bundle,
      headers: { 'content-type': 'application/octet-stream' }
    })
    if (String(versionCode) !== number) throw new Error(`The bundle is ${versionCode}, and this run built ${number}.`)
    const release = {
      name: number,
      versionCodes: [number],
      status,
      releaseNotes: [{ language: 'en-US', text: notes }]
    }
    await ask('Putting it on the internal track', `${edit}/tracks/internal`, {
      method: 'PUT',
      token,
      json: { track: 'internal', releases: [release] }
    })
    await ask('Committing the edit', `${edit}:commit`, { method: 'POST', token })
  } catch (error) {
    await ask('Dropping the edit', edit, { method: 'DELETE', token }).catch(() => {})
    throw error
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { env } = process
  const token = await signIn({ provider: env.PLAY_WORKLOAD_IDENTITY_PROVIDER, account: env.PLAY_SERVICE_ACCOUNT, env })
  console.log(`::add-mask::${token}`)
  await upload({
    token,
    app: 'io.openwaters.signalk',
    bundle: readFileSync(process.argv[2]),
    number: env.NUMBER,
    notes: env.NOTES,
    status: env.PLAY_RELEASE_STATUS || undefined
  })
  console.log(`Build ${env.NUMBER} is on Google Play's internal testing track.`)
}
