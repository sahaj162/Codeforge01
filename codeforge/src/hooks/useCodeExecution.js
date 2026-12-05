import { useCallback, useRef, useState } from 'react'
import { executeCode } from '../services/runner'
export function useCodeExecution() {
  const [s, set] = useState({ status: 'idle' })
  const busy = useRef(false)
  const run = useCallback(async (lang, code, stdin) => {
    if (busy.current) return
    busy.current = true
    set({ status: 'running', startedAt: Date.now() }) // clear the previous result so it isn't mistaken for this run's output
    try {
      const r = await executeCode(lang, code, stdin)
      // The result's "run" part is stored as "result" so it can't clash with the run() function returned below.
      const { run: result, ...rest } = r
      set({ status: r.ok ? 'success' : 'failed', ...rest, result })
    }
    catch (e) { set({ status: 'error', message: e.message }) }
    finally { busy.current = false }
  }, [])
  const clear = useCallback(() => set({ status: 'idle' }), [])
  return { ...s, run, clear }
}
