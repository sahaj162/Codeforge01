import { Component } from 'react'
export default class ErrorBoundary extends Component {
  state = { err: null }
  static getDerivedStateFromError(err) { return { err } }
  render() {
    if (!this.state.err) return this.props.children
    const { label = 'This page', onClose } = this.props
    return <div className="p" role="alert" style={{ padding: 20 }}><b>{label} hit an error.</b>
      <p className="muted">{String(this.state.err.message || this.state.err)}</p>
      <div className="row"><button onClick={() => this.setState({ err: null })}>Try again</button>{onClose ? <button onClick={onClose}>Close</button> : <button onClick={() => location.reload()}>Reload</button>}</div></div>
  }
}
