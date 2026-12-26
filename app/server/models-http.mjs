// HTTP route for the live model catalog.
//
// GET /api/models            cached catalog (probes on a cold cache)
// GET /api/models?refresh=1  re-probe the local CLI
// POST /api/models           same as ?refresh=1
//
// Same loopback/same-origin guard as every other API route. The route never
// sends a prompt: probing uses `/model`, a local CLI command.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertLocalRequest } from './local-guard.mjs'
import { normalizeApiPath, sendJson } from './http-json.mjs'
import { LiveError } from './live-error.mjs'
import { ModelCatalogError, getModelCatalog } from './models-catalog.mjs'
import { MODELS_API } from '../shared/routes.mjs'

const DEFAULT_CWD = fileURLToPath(new URL('../../', import.meta.url))

function wantsRefresh(req, url) {
  if ((req.method ?? 'GET').toUpperCase() === 'POST') return true
  const value = url.searchParams.get('refresh')
  return value === '1' || value === 'true'
}

export function createModelsHttp(options = {}) {
  const cwd = path.resolve(options.cwd || DEFAULT_CWD)
  const claudeBin = options.claudeBin || process.env.CLAUDE_BIN || 'claude.exe'

  async function handler(req, res) {
    let url
    try {
      url = new URL(req.url ?? '/', 'http://skein.local')
    } catch {
      sendJson(res, 400, { error: 'Invalid URL.' })
      return
    }
    const pathname = normalizeApiPath(req.url, MODELS_API)
    const method = (req.method ?? 'GET').toUpperCase()

    try {
      assertLocalRequest(req)

      if (pathname !== '/') {
        sendJson(res, 404, { error: `Unknown models endpoint: ${pathname}` })
        return
      }
      if (method !== 'GET' && method !== 'POST') {
        res.setHeader('Allow', 'GET, POST')
        sendJson(res, 405, { error: 'Use GET or POST for /api/models.' })
        return
      }
      if (method === 'POST') req.resume()

      const refresh = wantsRefresh(req, url)
      const catalog = await getModelCatalog({ refresh, cwd, claudeBin })
      console.log(
        `[models] ${catalog.source} · ${catalog.models.length} models · ` +
          `cli ${catalog.cliVersion} · ${catalog.durationMs} ms · ` +
          `$${catalog.totalCostUsd}` +
          (catalog.partial ? ` · partial (${catalog.probeErrors.length})` : ''),
      )
      sendJson(res, 200, catalog)
    } catch (error) {
      if (error instanceof LiveError || error instanceof ModelCatalogError) {
        sendJson(res, error.statusCode, {
          error: error.message,
          models: [],
          cliVersion: null,
          cachedAt: null,
          source: 'error',
          durationMs: 0,
          totalCostUsd: 0,
          partial: false,
          probeErrors: [],
        })
        return
      }
      console.error('[models] request failed', error)
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
        models: [],
        cliVersion: null,
        cachedAt: null,
        source: 'error',
        durationMs: 0,
        totalCostUsd: 0,
        partial: false,
        probeErrors: [],
      })
    }
  }

  return { handler }
}

export default createModelsHttp
