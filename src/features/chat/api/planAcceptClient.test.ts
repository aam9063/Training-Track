import { createPlanAccept, PlanAcceptError } from './planAcceptClient'
import type { PlanDraft } from '../model/types'

const draft: PlanDraft = {
  title: 'Plan',
  sport: 'running',
  start_date: '2026-12-14',
  end_date: '2026-12-20',
  summary: 's',
  sessions: [],
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

describe('createPlanAccept', () => {
  it('posts { draft } to plan-accept with the user JWT and returns the plan id', async () => {
    const fetchFn = vi.fn(async () => json({ planId: 'plan-1', sessionIds: [] }, 200))
    const accept = createPlanAccept({ endpoint: 'https://x/functions/v1/plan-accept', apiKey: 'anon', getAccessToken: async () => 'jwt', fetch: fetchFn })
    await expect(accept(draft)).resolves.toEqual({ planId: 'plan-1' })
    expect(fetchFn).toHaveBeenCalledWith('https://x/functions/v1/plan-accept', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt', 'Content-Type': 'application/json', apikey: 'anon' },
      body: JSON.stringify({ draft }),
    })
  })

  it('maps 422 to invalid_plan, 401 to unauthorized and other failures to failed', async () => {
    const cases: Array<[number, string]> = [
      [422, 'invalid_plan'],
      [401, 'unauthorized'],
      [500, 'failed'],
    ]
    for (const [status, code] of cases) {
      const accept = createPlanAccept({ endpoint: 'e', getAccessToken: async () => 'jwt', fetch: async () => json({ error: 'x' }, status) })
      await expect(accept(draft)).rejects.toMatchObject({ name: 'PlanAcceptError', code })
    }
  })

  it('fails without a session and on network errors without calling twice', async () => {
    const fetchFn = vi.fn(async () => json({}, 200))
    await expect(createPlanAccept({ endpoint: 'e', getAccessToken: async () => null, fetch: fetchFn })(draft)).rejects.toBeInstanceOf(PlanAcceptError)
    expect(fetchFn).not.toHaveBeenCalled()
    const offline = createPlanAccept({
      endpoint: 'e',
      getAccessToken: async () => 'jwt',
      fetch: async () => {
        throw new TypeError('offline')
      },
    })
    await expect(offline(draft)).rejects.toMatchObject({ code: 'network' })
  })
})
