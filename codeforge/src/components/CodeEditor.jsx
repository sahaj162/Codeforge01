import Editor from '@monaco-editor/react'
import { useRef } from 'react'
export default function CodeEditor({ path, value, onChange, language, theme, prefs, onRun, onSave, onCursor, onReady }) {
  const cb = useRef({}); cb.current = { onRun, onSave }
  const before = m => [['cf-dark', 'vs-dark', '#111111'], ['cf-light', 'vs', '#FFFFFF']].forEach(([n, base, bg]) =>
    m.editor.defineTheme(n, { base, inherit: true, rules: [], colors: { 'editor.background': bg } }))
  const mount = (ed, m) => {
    ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.Enter, () => cb.current.onRun())
    ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => cb.current.onSave())
    ed.onDidChangeCursorPosition(e => onCursor(e.position))
    onReady?.(ed)
    ed.focus()
  }
  return <Editor height="100%" path={path || 'file.' + language} language={language} value={value}
    theme={theme === 'dark' ? 'cf-dark' : 'cf-light'} beforeMount={before} onMount={mount}
    onChange={v => onChange(v ?? '')} loading={<div className="p muted">Loading editor…</div>}
    options={{ fontFamily: "'JetBrains Mono', Menlo, Consolas, monospace", fontSize: prefs.font, tabSize: prefs.tab, wordWrap: prefs.wrap ? 'on' : 'off',
      minimap: { enabled: prefs.minimap }, automaticLayout: true, folding: true,
      bracketPairColorization: { enabled: true }, scrollBeyondLastLine: false, autoClosingBrackets: 'always' }} />
}
