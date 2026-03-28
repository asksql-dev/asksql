import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: "2rem", textAlign: "center", fontFamily: "system-ui" }}>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 300, color: "#333" }}>Something went wrong</h1>
          <p style={{ color: "#999", marginTop: "0.5rem" }}>{this.state.error}</p>
          <button
            style={{ marginTop: "1rem", padding: "0.4rem 1rem", border: "1px solid #ddd", borderRadius: "4px", background: "white", cursor: "pointer" }}
            onClick={() => { this.setState({ hasError: false, error: "" }); window.location.hash = ""; }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
